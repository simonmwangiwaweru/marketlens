import crypto from "node:crypto";
import { Type } from "@google/genai";
import type { Schema } from "@google/genai";
import {
  extractJsonFromText,
  FALLBACK_MODEL,
  GeminiClientError,
  generateStructuredJson,
} from "./gemini.ts";
import { logger } from "./logger.ts";
import { searchAndFetchLiveSources } from "./webSearch.ts";
import {
  RawResearchModelOutputSchema,
  ResearchAgentInputSchema,
  ResearchAgentOutputSchema,
  SOURCE_TYPES,
} from "../schemas/index.ts";
import type {
  AgentError,
  AgentResult,
  AgentTrace,
  Claim,
  ClaimSection,
  ResearchAgentInput,
  ResearchAgentOutput,
  ResearchGap,
  SourceType,
  TokenUsage,
} from "../schemas/index.ts";

export interface ResearchAgentContext {
  runId: string;
  onTrace?: (trace: AgentTrace) => void;
}

export interface GroundedResearchAgentConfig {
  agentName: string;
  section: ClaimSection;
  systemInstruction: string;
  buildPrompt: (input: ResearchAgentInput, validationFeedback?: string) => string;
  requireOfficialConfirmationFlag?: boolean;
}

const RESEARCH_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ["claims", "gaps"],
  properties: {
    claims: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: [
          "question",
          "text",
          "sourceUrl",
          "sourceTitle",
          "sourceQuote",
          "sourceType",
          "confidence",
        ],
        properties: {
          question: {
            type: Type.STRING,
            description: "The research question this claim answers.",
          },
          text: {
            type: Type.STRING,
            description: "One specific, concrete factual statement.",
          },
          sourceUrl: {
            type: Type.STRING,
            description: "Direct HTTP/HTTPS URL from Google Search results.",
          },
          sourceTitle: {
            type: Type.STRING,
            description: "Title of the cited web page or publication.",
          },
          sourceQuote: {
            type: Type.STRING,
            description: "Exact short passage from the source supporting the claim.",
          },
          sourceType: {
            type: Type.STRING,
            enum: ["official", "industry", "news", "other"],
            description:
              "Classification of source authority: official (government, customs, standards body), industry (trade association, market report, B2B platform), news (news outlet), or other.",
          },
          needsOfficialConfirmation: {
            type: Type.BOOLEAN,
            description:
              "For regulatory/import claims: true if sourceType is not official, false if official.",
          },
          confidence: {
            type: Type.NUMBER,
            description: "Confidence score between 0 and 1.",
          },
        },
      },
    },
    gaps: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        required: ["question", "reason"],
        properties: {
          question: {
            type: Type.STRING,
            description: "Research question that could not be answered with a grounded source.",
          },
          reason: {
            type: Type.STRING,
            description: "Why verifiable source evidence was unavailable.",
          },
        },
      },
    },
  },
};

function mergeTokens(a: TokenUsage | null, b: TokenUsage): TokenUsage {
  if (!a) return b;
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    totalTokens: a.totalTokens + b.totalTokens,
  };
}

function formatZodIssues(issues: { path: PropertyKey[]; message: string }[]): string {
  return issues
    .map((issue) => `${issue.path.map(String).join(".") || "root"}: ${issue.message}`)
    .join("; ");
}

function isValidHttpUrl(candidate?: string | null): candidate is string {
  if (!candidate) return false;
  const trimmed = candidate.trim();
  if (!trimmed.startsWith("http://") && !trimmed.startsWith("https://")) {
    return false;
  }
  const lower = trimmed.toLowerCase();
  if (
    lower.includes("example.com") ||
    lower.includes("placeholder") ||
    lower === "https://" ||
    lower === "http://"
  ) {
    return false;
  }
  try {
    const parsed = new URL(trimmed);
    return Boolean(parsed.hostname && parsed.hostname.includes("."));
  } catch {
    return false;
  }
}

function isValidQuote(candidate?: string | null): candidate is string {
  if (!candidate) return false;
  const trimmed = candidate.trim();
  if (trimmed.length < 6) return false;
  const lower = trimmed.toLowerCase();
  return !["n/a", "none", "unknown", "not available", "unavailable"].includes(lower);
}

function clampConfidence(value?: number | null): number {
  if (typeof value !== "number" || Number.isNaN(value)) return 0.7;
  return Math.max(0, Math.min(1, Math.round(value * 100) / 100));
}

function deriveSourceTitle(rawTitle: string | null | undefined, sourceUrl: string): string {
  const clean = rawTitle?.trim();
  if (clean && clean.toLowerCase() !== "unknown" && clean.toLowerCase() !== "n/a") {
    return clean;
  }
  try {
    return new URL(sourceUrl).hostname.replace(/^www\./, "");
  } catch {
    return sourceUrl;
  }
}

function inferSourceTypeFromUrl(sourceUrl: string): SourceType {
  try {
    const host = new URL(sourceUrl).hostname.toLowerCase();
    if (
      host.endsWith(".gov") ||
      host.includes(".gov.") ||
      host.includes(".go.") ||
      host.endsWith(".int") ||
      host.includes("customs") ||
      host.includes("wto.org") ||
      host.includes("intracen.org") ||
      host.includes("fao.org") ||
      host.includes("comtrade") ||
      host.includes("moiat") ||
      host.includes("moccae") ||
      host.includes("kephis") ||
      host.includes("esma.") ||
      host.includes("gso.org")
    ) {
      return "official";
    }
    if (
      host.includes("reuters") ||
      host.includes("bloomberg") ||
      host.includes("gulfnews") ||
      host.includes("khaleejtimes") ||
      host.includes("thenational") ||
      host.includes("bbc.") ||
      host.includes("ft.com") ||
      host.includes("cnbc") ||
      host.includes("businessdaily")
    ) {
      return "news";
    }
    if (
      host.includes("chamber") ||
      host.includes("euromonitor") ||
      host.includes("statista") ||
      host.includes("mordor") ||
      host.includes("grandview") ||
      host.includes("trademap") ||
      host.includes("tradeling") ||
      host.includes("gulfood") ||
      host.includes("trade")
    ) {
      return "industry";
    }
    return "other";
  } catch {
    return "other";
  }
}

function normalizeSourceType(
  rawType: string | null | undefined,
  sourceUrl: string
): SourceType {
  const candidate = rawType?.trim().toLowerCase();
  if (candidate && (SOURCE_TYPES as readonly string[]).includes(candidate)) {
    return candidate as SourceType;
  }
  return inferSourceTypeFromUrl(sourceUrl);
}

function buildFallbackSearchQueries(input: ResearchAgentInput, section: ClaimSection): string[] {
  const { product, originCountry, targetMarket } = input;
  const shortProduct = product.split(/\s+/).slice(0, 3).join(" ");
  switch (section) {
    case "demand":
      return [
        `${originCountry} ${shortProduct} exports ${targetMarket}`,
        `${targetMarket} ${shortProduct} market demand imports`,
        `${originCountry} ${targetMarket} trade exports`,
      ];
    case "competitors":
      return [
        `${shortProduct} exporters suppliers ${targetMarket}`,
        `${originCountry} ${shortProduct} exporters`,
        `${targetMarket} ${shortProduct} trade market`,
      ];
    case "requirements":
      return [
        `${targetMarket} food import customs requirements`,
        `${originCountry} ${targetMarket} trade export rules`,
        `${targetMarket} import regulations customs labeling`,
      ];
    case "buyers":
      return [
        `${targetMarket} ${shortProduct} distributors importers retail`,
        `${targetMarket} ${shortProduct} wholesalers supermarkets`,
        `${originCountry} exporters buyers ${targetMarket}`,
      ];
  }
}

export async function runGroundedResearchAgent(
  config: GroundedResearchAgentConfig,
  rawInput: ResearchAgentInput,
  context: ResearchAgentContext
): Promise<AgentResult<ResearchAgentOutput>> {
  const { agentName, section } = config;
  const traceId = `trace_${crypto.randomUUID()}`;
  const startMs = Date.now();
  const startTime = new Date(startMs).toISOString();

  const inputSummary = `${rawInput.product} | ${rawInput.originCountry} -> ${rawInput.targetMarket} (${rawInput.task?.questions?.length ?? 0} ${section} questions)`;

  let trace: AgentTrace = {
    id: traceId,
    runId: context.runId,
    agentName,
    startTime,
    endTime: null,
    durationMs: null,
    inputSummary,
    outputSummary: null,
    tokens: null,
    model: null,
    status: "queued",
    attempt: 1,
    error: null,
  };

  const emitTrace = (patch: Partial<AgentTrace>) => {
    trace = { ...trace, ...patch };
    context.onTrace?.(trace);
  };

  emitTrace({ status: "queued" });

  const inputParsed = ResearchAgentInputSchema.safeParse(rawInput);
  if (!inputParsed.success) {
    const message = formatZodIssues(inputParsed.error.issues);
    const endMs = Date.now();
    const error: AgentError = {
      code: "INVALID_INPUT",
      message,
      agentName,
      retryable: false,
      details: inputParsed.error.issues,
    };
    emitTrace({
      status: "failed",
      endTime: new Date(endMs).toISOString(),
      durationMs: endMs - startMs,
      error: message,
    });
    return { ok: false, error, trace };
  }

  const input = inputParsed.data;
  let totalTokens: TokenUsage | null = null;
  let lastModel: string | null = null;
  let validationFeedback: string | undefined;

  for (let validationAttempt = 1; validationAttempt <= 2; validationAttempt++) {
    if (validationAttempt > 1) {
      emitTrace({
        status: "retrying",
        attempt: validationAttempt,
        error: `Validation failed on attempt 1 (${validationFeedback}); retrying once.`,
      });
    }

    try {
      const basePrompt = config.buildPrompt(input, validationFeedback);
      let geminiRes;

      try {
        geminiRes = await generateStructuredJson({
          systemInstruction: config.systemInstruction,
          prompt: basePrompt,
          responseSchema: RESEARCH_RESPONSE_SCHEMA,
          useSearchGrounding: true,
          onAttempt: ({ model, attempt, isFallback }) => {
            lastModel = model;
            emitTrace({
              model,
              status:
                attempt > 1 || isFallback || validationAttempt > 1
                  ? "retrying"
                  : "running",
            });
          },
          onRetry: ({ model, attempt, delayMs }) => {
            emitTrace({
              model,
              status: "retrying",
              error: `Transient error on ${model} (call ${attempt}); backing off ${delayMs}ms.`,
            });
          },
        });
      } catch (groundingErr) {
        if (
          !(groundingErr instanceof GeminiClientError) ||
          groundingErr.code !== "SEARCH_GROUNDING_RATE_LIMITED"
        ) {
          throw groundingErr;
        }

        emitTrace({
          status: "running",
          error: null,
        });

        const fallbackQueries = buildFallbackSearchQueries(input, section);
        const liveSources = await searchAndFetchLiveSources(fallbackQueries, {
          maxPages: 4,
          keywords: [input.product, input.originCountry, input.targetMarket, section],
          targetMarket: input.targetMarket,
          originCountry: input.originCountry,
          product: input.product,
          section,
        });

        if (liveSources.length === 0) {
          throw new GeminiClientError(
            "NO_LIVE_SOURCES",
            `Live web search could not retrieve readable public pages for ${section}.`,
            true
          );
        }

        const sourceBundle = liveSources
          .map(
            (s, idx) =>
              `[SOURCE ${idx + 1}]\nURL: ${s.url}\nTITLE: ${s.title}\nFETCHED_PAGE_TEXT:\n${s.excerpt}`
          )
          .join("\n\n---\n\n");

        const fetchedPrompt = `${basePrompt}

CRITICAL SOURCE GROUNDING RULES (LIVE SERVER-FETCHED WEB PAGES):
Extract useful, concrete, source-backed export intelligence from the LIVE FETCHED WEB SOURCES below to help an exporter entering ${input.targetMarket}.
1. Every claim's "sourceUrl" MUST be copied EXACTLY from a "URL:" line below.
2. Every claim's "sourceTitle" MUST match that source's "TITLE:".
3. Every claim's "sourceQuote" MUST be an EXACT, verbatim substring copied word-for-word from that source's "FETCHED_PAGE_TEXT:" (8 to 26 words, preserving exact punctuation and capitalization) so automated verification matches it 100%.
4. Include ONLY verified facts from these sources that are genuinely accurate for "${input.product}" or explicitly labeled as general ${input.targetMarket} commercial/customs rules (for example, "General ${input.targetMarket} customs rules state..." rather than pretending a general rule is specific to "${input.product}"). NEVER invent, exaggerate, or imply market demand for "${input.product}" if the sources do not mention "${input.product}".
5. If none of the fetched sources contain product-specific facts for "${input.product}", return fewer or zero claims and clearly record the unanswered questions in "gaps".
6. For any specific sub-question in the plan not answered by these sources, record it in "gaps".

${sourceBundle}`;

        geminiRes = await generateStructuredJson({
          systemInstruction: config.systemInstruction,
          prompt: fetchedPrompt,
          responseSchema: RESEARCH_RESPONSE_SCHEMA,
          primaryModel: FALLBACK_MODEL,
          fallbackModel: FALLBACK_MODEL,
          timeoutMs: 25000,
          useSearchGrounding: false,
          onAttempt: ({ model, attempt, isFallback }) => {
            lastModel = model;
            emitTrace({
              model,
              status:
                attempt > 1 || isFallback || validationAttempt > 1
                  ? "retrying"
                  : "running",
            });
          },
          onRetry: ({ model, attempt, delayMs }) => {
            emitTrace({
              model,
              status: "retrying",
              error: `Transient error on ${model} (call ${attempt}); backing off ${delayMs}ms.`,
            });
          },
        });
      }

      totalTokens = mergeTokens(totalTokens, geminiRes.tokens);
      lastModel = geminiRes.modelUsed;

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(extractJsonFromText(geminiRes.text));
      } catch (parseErr) {
        validationFeedback = `Invalid JSON syntax: ${
          parseErr instanceof Error ? parseErr.message : String(parseErr)
        }`;
        logger.warn(agentName, "JSON parse failed", {
          runId: context.runId,
          attempt: validationAttempt,
          error: validationFeedback,
        });
        continue;
      }

      const rawValidation = RawResearchModelOutputSchema.safeParse(parsedJson);
      if (!rawValidation.success) {
        validationFeedback = formatZodIssues(rawValidation.error.issues);
        logger.warn(agentName, "Raw output validation failed", {
          runId: context.runId,
          attempt: validationAttempt,
          error: validationFeedback,
        });
        continue;
      }

      const claims: Claim[] = [];
      const gaps: ResearchGap[] = [];
      const seenGapQuestions = new Set<string>();

      const addGap = (question: string, reason: string) => {
        const cleanQuestion = question.trim();
        const key = cleanQuestion.toLowerCase();
        if (!cleanQuestion || seenGapQuestions.has(key)) return;
        seenGapQuestions.add(key);
        gaps.push({
          id: `gap_${section}_${gaps.length + 1}`,
          section,
          question: cleanQuestion,
          reason: reason.trim() || "No grounded source passage found.",
        });
      };

      const groundingTitleByUrl = new Map<string, string>(
        geminiRes.groundingSources.map((s) => [s.url, s.title])
      );

      for (let i = 0; i < rawValidation.data.claims.length; i++) {
        const rawClaim = rawValidation.data.claims[i];
        const fallbackQuestion =
          rawClaim.question?.trim() ||
          input.task.questions[i % input.task.questions.length] ||
          rawClaim.text;

        if (
          !isValidHttpUrl(rawClaim.sourceUrl) ||
          !isValidQuote(rawClaim.sourceQuote)
        ) {
          addGap(
            fallbackQuestion,
            "Excluded candidate claim missing a valid sourceUrl or supporting sourceQuote."
          );
          continue;
        }

        const cleanUrl = rawClaim.sourceUrl.trim();
        const sourceType = normalizeSourceType(rawClaim.sourceType, cleanUrl);
        const matchedGroundingTitle = groundingTitleByUrl.get(cleanUrl);

        claims.push({
          id: `claim_${section}_${claims.length + 1}`,
          section,
          text: rawClaim.text.trim(),
          sourceUrl: cleanUrl,
          sourceTitle: deriveSourceTitle(
            rawClaim.sourceTitle || matchedGroundingTitle,
            cleanUrl
          ),
          sourceQuote: rawClaim.sourceQuote.trim(),
          sourceType,
          ...(config.requireOfficialConfirmationFlag
            ? { needsOfficialConfirmation: sourceType !== "official" }
            : {}),
          confidence: clampConfidence(rawClaim.confidence),
          status: "unverified",
        });
      }

      for (const rawGap of rawValidation.data.gaps) {
        addGap(
          rawGap.question,
          rawGap.reason?.trim() ||
            "Insufficient verifiable public web data from Google Search grounding."
        );
      }

      if (claims.length === 0 && gaps.length === 0) {
        validationFeedback =
          "Output contained neither grounded claims nor research gaps.";
        logger.warn(agentName, "Empty claims and gaps", {
          runId: context.runId,
          attempt: validationAttempt,
        });
        continue;
      }

      const finalValidation = ResearchAgentOutputSchema.safeParse({
        claims,
        gaps,
      });

      if (!finalValidation.success) {
        validationFeedback = formatZodIssues(finalValidation.error.issues);
        logger.warn(agentName, "Final ResearchAgentOutput validation failed", {
          runId: context.runId,
          attempt: validationAttempt,
          error: validationFeedback,
        });
        continue;
      }

      const endMs = Date.now();
      const outputSummary = `Extracted ${finalValidation.data.claims.length} grounded claims (unverified) and ${finalValidation.data.gaps.length} research gaps.${
        geminiRes.fallbackUsed ? ` [Fallback model: ${geminiRes.modelUsed}]` : ""
      }`;

      emitTrace({
        status: "completed",
        endTime: new Date(endMs).toISOString(),
        durationMs: endMs - startMs,
        outputSummary,
        tokens: totalTokens,
        model: lastModel,
        attempt: validationAttempt,
        error: null,
      });

      return {
        ok: true,
        data: finalValidation.data,
        trace,
      };
    } catch (err) {
      const endMs = Date.now();
      const agentError: AgentError =
        err instanceof GeminiClientError
          ? {
              code: err.code,
              message: err.message,
              agentName,
              retryable: err.retryable,
            }
          : {
              code: "AGENT_EXECUTION_ERROR",
              message: err instanceof Error ? err.message : String(err),
              agentName,
              retryable: false,
            };

      logger.error(agentName, "Grounded research agent failed", {
        runId: context.runId,
        code: agentError.code,
        message: agentError.message,
      });

      emitTrace({
        status: "failed",
        endTime: new Date(endMs).toISOString(),
        durationMs: endMs - startMs,
        tokens: totalTokens,
        model: lastModel,
        attempt: validationAttempt,
        error: agentError.message,
      });

      return { ok: false, error: agentError, trace };
    }
  }

  const endMs = Date.now();
  const message = `${agentName} output failed schema validation after retry: ${
    validationFeedback ?? "Unknown validation failure"
  }`;
  const error: AgentError = {
    code: "SCHEMA_VALIDATION_FAILED",
    message,
    agentName,
    retryable: false,
    details: validationFeedback,
  };

  emitTrace({
    status: "failed",
    endTime: new Date(endMs).toISOString(),
    durationMs: endMs - startMs,
    tokens: totalTokens,
    model: lastModel,
    attempt: 2,
    error: message,
  });

  return { ok: false, error, trace };
}
