import crypto from "node:crypto";
import { Type } from "@google/genai";
import type { Schema } from "@google/genai";
import {
  extractJsonFromText,
  GeminiClientError,
  generateStructuredJson,
} from "../lib/gemini.ts";
import { logger } from "../lib/logger.ts";
import { sanitizePlainText } from "../lib/sanitize.ts";
import {
  buildReportWriterPrompt,
  REPORT_WRITER_SYSTEM_INSTRUCTION,
} from "../prompts/reportWriterAgent.ts";
import {
  FinalReportSchema,
  ReportWriterModelOutputSchema,
} from "../schemas/index.ts";
import type {
  AgentError,
  AgentResult,
  AgentTrace,
  Claim,
  FinalReport,
  MarketAnalysisInput,
  ReportCitedSentence,
  ResearchGap,
  TokenUsage,
} from "../schemas/index.ts";

export interface ReportWriterInput {
  input: MarketAnalysisInput;
  claims: Claim[];
  gaps: ResearchGap[];
  rejectedClaims: Claim[];
  uncheckedClaims: Claim[];
}

export interface ReportWriterContext {
  runId: string;
  onTrace?: (trace: AgentTrace) => void;
}

const CITED_SENTENCE_ARRAY_SCHEMA: Schema = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    required: ["text", "claimIds"],
    properties: {
      text: { type: Type.STRING },
      claimIds: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
      },
    },
  },
};

const REPORT_WRITER_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: [
    "executiveSummary",
    "keyOpportunities",
    "keyRisks",
    "suggestedNextSteps",
    "whatWeCouldNotFind",
  ],
  properties: {
    executiveSummary: CITED_SENTENCE_ARRAY_SCHEMA,
    keyOpportunities: CITED_SENTENCE_ARRAY_SCHEMA,
    keyRisks: CITED_SENTENCE_ARRAY_SCHEMA,
    suggestedNextSteps: CITED_SENTENCE_ARRAY_SCHEMA,
    whatWeCouldNotFind: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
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

function buildDeterministicWhatWeCouldNotFind(
  gaps: ResearchGap[],
  uncheckedClaims: Claim[]
): string[] {
  const items: string[] = [];
  const seen = new Set<string>();

  for (const gap of gaps) {
    const q = sanitizePlainText(gap.question, 320);
    const r = sanitizePlainText(gap.reason, 260);
    const line = `${q} — ${r}`;
    const key = line.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      items.push(line);
    }
  }

  for (const claim of uncheckedClaims) {
    const title = sanitizePlainText(claim.sourceTitle, 160);
    const reason = sanitizePlainText(
      claim.verifierReason || "the source page could not be reached or read",
      200
    );
    const line = `A candidate finding from "${title}" could not be verified because ${reason.replace(/\.$/, "")}.`;
    const key = line.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      items.push(line);
    }
  }

  return items;
}

function filterAndValidateCitedSentences(
  sentences: ReportCitedSentence[],
  allowedIds: Set<string>,
  sectionName: string,
  ensureSuggestionLabel = false
): {
  valid: ReportCitedSentence[];
  dropped: Array<{ section: string; text: string; invalidClaimIds: string[] }>;
} {
  const valid: ReportCitedSentence[] = [];
  const dropped: Array<{ section: string; text: string; invalidClaimIds: string[] }> = [];

  for (const item of sentences) {
    let text = sanitizePlainText(item.text, 700);
    if (!text) continue;

    const rawIds = Array.isArray(item.claimIds) ? item.claimIds : [];
    const dedupIds = Array.from(
      new Set(rawIds.map((id) => String(id).trim()).filter(Boolean))
    );

    const invalidIds = dedupIds.filter((id) => !allowedIds.has(id));
    if (dedupIds.length === 0 || invalidIds.length > 0) {
      dropped.push({
        section: sectionName,
        text,
        invalidClaimIds: dedupIds.length === 0 ? ["<none>"] : invalidIds,
      });
      continue;
    }

    if (
      ensureSuggestionLabel &&
      !/^suggested\b/i.test(text) &&
      !/^suggestion:/i.test(text)
    ) {
      text = `Suggested next step: ${text}`;
    }

    valid.push({
      text,
      claimIds: dedupIds,
    });
  }

  return { valid, dropped };
}

export async function runReportWriterAgent(
  rawInput: ReportWriterInput,
  context: ReportWriterContext
): Promise<AgentResult<FinalReport>> {
  const agentName = "ReportWriterAgent";
  const traceId = `trace_${crypto.randomUUID()}`;
  const startMs = Date.now();
  const startTime = new Date(startMs).toISOString();

  // Strictly accept ONLY verified or verified_partial claims
  const verifiedClaims = rawInput.claims.filter(
    (c) => c.status === "verified" || c.status === "verified_partial"
  );
  const allowedIds = new Set(verifiedClaims.map((c) => c.id));

  let trace: AgentTrace = {
    id: traceId,
    runId: context.runId,
    agentName,
    startTime,
    endTime: null,
    durationMs: null,
    inputSummary: `Synthesize report from ${verifiedClaims.length} verified/partial claims, ${rawInput.gaps.length} gaps, ${rawInput.uncheckedClaims.length} unchecked claims`,
    outputSummary: null,
    tokens: null,
    model: null,
    status: "running",
    attempt: 1,
    error: null,
    fallbackUsed: false,
  };

  const emitTrace = (patch: Partial<AgentTrace>) => {
    trace = { ...trace, ...patch };
    context.onTrace?.(trace);
  };

  emitTrace({ status: "running" });

  const deterministicNotFound = buildDeterministicWhatWeCouldNotFind(
    rawInput.gaps,
    rawInput.uncheckedClaims
  );

  // Hard rule: if no claims were verified, return an honest message instead of calling the model
  if (verifiedClaims.length === 0) {
    const endMs = Date.now();
    const insufficientReport: FinalReport = FinalReportSchema.parse({
      executiveSummary: [],
      keyOpportunities: [],
      keyRisks: [],
      suggestedNextSteps: [],
      whatWeCouldNotFind: deterministicNotFound,
      insufficientEvidence: true,
      noticeMessage: "Not enough verified information to summarise",
      droppedSentencesCount: 0,
    });

    emitTrace({
      status: "completed",
      endTime: new Date(endMs).toISOString(),
      durationMs: endMs - startMs,
      outputSummary:
        "0 verified claims available; returned 'Not enough verified information to summarise' without calling model.",
    });

    return {
      ok: true,
      data: insufficientReport,
      trace,
    };
  }

  let totalTokens: TokenUsage | null = null;
  let lastModel: string | null = null;
  let anyFallback = false;
  let validationFeedback: string | undefined;

  for (let validationAttempt = 1; validationAttempt <= 2; validationAttempt++) {
    if (validationAttempt > 1) {
      emitTrace({
        status: "retrying",
        attempt: validationAttempt,
        error: `ReportWriter schema check failed on attempt 1 (${validationFeedback}); retrying once.`,
      });
    }

    try {
      const geminiRes = await generateStructuredJson({
        systemInstruction: REPORT_WRITER_SYSTEM_INSTRUCTION,
        prompt: buildReportWriterPrompt({
          input: rawInput.input,
          verifiedClaims,
          gaps: rawInput.gaps,
          rejectedCount: rawInput.rejectedClaims.length,
          uncheckedClaims: rawInput.uncheckedClaims,
          validationFeedback,
        }),
        responseSchema: REPORT_WRITER_RESPONSE_SCHEMA,
        useSearchGrounding: false,
        temperature: 0,
        seed: 0,
        timeoutMs: 30_000,
        onAttempt: ({ model, attempt, isFallback }) => {
          lastModel = model;
          if (isFallback) anyFallback = true;
          emitTrace({
            model,
            fallbackUsed: anyFallback || isFallback,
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
            retryDelayMs: delayMs,
            error: `Transient error on ${model} (call ${attempt}); retrying after ${delayMs}ms.`,
          });
        },
      });

      totalTokens = mergeTokens(totalTokens, geminiRes.tokens);
      lastModel = geminiRes.modelUsed;
      if (geminiRes.fallbackUsed) anyFallback = true;

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(extractJsonFromText(geminiRes.text));
      } catch (parseErr) {
        validationFeedback = `Invalid JSON: ${
          parseErr instanceof Error ? parseErr.message : String(parseErr)
        }`;
        continue;
      }

      const validated = ReportWriterModelOutputSchema.safeParse(parsedJson);
      if (!validated.success) {
        validationFeedback = validated.error.issues
          .map((i) => `${i.path.join(".") || "root"}: ${i.message}`)
          .join("; ");
        continue;
      }

      // Deterministic check: every claimId must exist and be verified or verified_partial.
      const execCheck = filterAndValidateCitedSentences(
        validated.data.executiveSummary,
        allowedIds,
        "executiveSummary"
      );
      const oppCheck = filterAndValidateCitedSentences(
        validated.data.keyOpportunities,
        allowedIds,
        "keyOpportunities"
      );
      const riskCheck = filterAndValidateCitedSentences(
        validated.data.keyRisks,
        allowedIds,
        "keyRisks"
      );
      const stepCheck = filterAndValidateCitedSentences(
        validated.data.suggestedNextSteps,
        allowedIds,
        "suggestedNextSteps",
        true
      );

      const allDropped = [
        ...execCheck.dropped,
        ...oppCheck.dropped,
        ...riskCheck.dropped,
        ...stepCheck.dropped,
      ];

      if (allDropped.length > 0) {
        logger.warn(agentName, "Dropped unreferenced or invalid-claimId sentences", {
          runId: context.runId,
          droppedCount: allDropped.length,
          dropped: allDropped.map((d) => ({
            section: d.section,
            invalidClaimIds: d.invalidClaimIds,
          })),
        });
      }

      const modelNotFound = validated.data.whatWeCouldNotFind
        .map((line) => sanitizePlainText(line, 420))
        .filter(Boolean);

      const mergedNotFound =
        deterministicNotFound.length > 0
          ? deterministicNotFound
          : modelNotFound;

      const finalReport = FinalReportSchema.parse({
        executiveSummary: execCheck.valid,
        keyOpportunities: oppCheck.valid,
        keyRisks: riskCheck.valid,
        suggestedNextSteps: stepCheck.valid,
        whatWeCouldNotFind: mergedNotFound,
        insufficientEvidence:
          execCheck.valid.length === 0 &&
          oppCheck.valid.length === 0 &&
          riskCheck.valid.length === 0,
        noticeMessage:
          execCheck.valid.length === 0 &&
          oppCheck.valid.length === 0 &&
          riskCheck.valid.length === 0
            ? "Not enough verified information to summarise"
            : null,
        droppedSentencesCount: allDropped.length,
      });

      const endMs = Date.now();
      const droppedSuffix =
        allDropped.length > 0
          ? ` Dropped ${allDropped.length} unreferenced sentence(s).`
          : "";
      const fallbackSuffix = anyFallback
        ? ` [Fallback model: ${lastModel}]`
        : "";

      emitTrace({
        status: "completed",
        endTime: new Date(endMs).toISOString(),
        durationMs: endMs - startMs,
        outputSummary: `Assembled cited report (${execCheck.valid.length} summary, ${oppCheck.valid.length} opportunities, ${riskCheck.valid.length} risks, ${stepCheck.valid.length} suggested steps).${droppedSuffix}${fallbackSuffix}`,
        tokens: totalTokens,
        model: lastModel,
        attempt: validationAttempt,
        fallbackUsed: anyFallback,
        retryDelayMs: null,
        error: null,
      });

      return {
        ok: true,
        data: finalReport,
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
              code: "REPORT_WRITER_ERROR",
              message: err instanceof Error ? err.message : String(err),
              agentName,
              retryable: false,
            };

      emitTrace({
        status: "failed",
        endTime: new Date(endMs).toISOString(),
        durationMs: endMs - startMs,
        tokens: totalTokens,
        model: lastModel,
        attempt: validationAttempt,
        fallbackUsed: anyFallback,
        error: agentError.message,
      });

      return { ok: false, error: agentError, trace };
    }
  }

  const endMs = Date.now();
  const message = `ReportWriter output failed schema validation after retry: ${
    validationFeedback ?? "Unknown error"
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
    fallbackUsed: anyFallback,
    error: message,
  });

  return { ok: false, error, trace };
}
