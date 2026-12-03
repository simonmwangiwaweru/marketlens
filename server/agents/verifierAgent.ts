import crypto from "node:crypto";
import { Type } from "@google/genai";
import type { Schema } from "@google/genai";
import { createPageCache, fetchPage, type PageCache } from "../lib/fetchPage.ts";
import {
  extractJsonFromText,
  generateStructuredJson,
} from "../lib/gemini.ts";
import { logger } from "../lib/logger.ts";
import {
  buildVerifierPrompt,
  VERIFIER_SYSTEM_INSTRUCTION,
} from "../prompts/verifierAgent.ts";
import {
  VerifierModelOutputSchema,
} from "../schemas/index.ts";
import type {
  AgentError,
  AgentResult,
  AgentTrace,
  Claim,
  ClaimSection,
  SectionVerificationCounts,
  TokenUsage,
  VerificationSummary,
  VerifierModelOutput,
} from "../schemas/index.ts";

export interface VerifierInput {
  claims: Claim[];
}

export interface VerifierOutput {
  claims: Claim[];
  summary: VerificationSummary;
}

export interface VerifierContext {
  runId: string;
  onTrace?: (trace: AgentTrace) => void;
  onClaimVerified?: (claim: Claim) => void;
}

const VERIFIER_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ["verdict", "reason", "supportingPassage"],
  properties: {
    verdict: {
      type: Type.STRING,
      enum: ["supported", "partially_supported", "unsupported", "contradicted"],
    },
    reason: {
      type: Type.STRING,
      description: "One sentence explaining the verdict from the provided text only.",
    },
    supportingPassage: {
      type: Type.STRING,
      description: "Exact supporting passage from the provided text, or empty string.",
    },
  },
};

function normalizeForMatch(text: string): string {
  return text
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenizeWords(normalized: string): string[] {
  return normalized ? normalized.split(" ").filter(Boolean) : [];
}

function segmentMatchesPage(
  segment: string,
  normPage: string,
  pageWords: string[]
): { found: boolean; approxCharIndex: number } {
  const normSeg = normalizeForMatch(segment);
  if (!normSeg) return { found: true, approxCharIndex: 0 };

  const exactIdx = normPage.indexOf(normSeg);
  if (exactIdx !== -1) {
    return { found: true, approxCharIndex: exactIdx };
  }

  const segWords = tokenizeWords(normSeg);
  if (segWords.length === 0) return { found: true, approxCharIndex: 0 };
  if (pageWords.length === 0) return { found: false, approxCharIndex: -1 };

  // Fuzzy ordered subsequence check within a local window
  const windowSize = Math.max(segWords.length + 4, Math.ceil(segWords.length * 1.45));
  const requiredRatio = segWords.length <= 4 ? 1.0 : 0.78;
  const requiredMatches = Math.ceil(segWords.length * requiredRatio);

  const firstWord = segWords[0];
  const anchorSet = new Set(segWords.slice(0, Math.min(3, segWords.length)));

  for (let start = 0; start < pageWords.length; start++) {
    if (pageWords[start] !== firstWord && !anchorSet.has(pageWords[start])) {
      continue;
    }

    const end = Math.min(pageWords.length, start + windowSize);
    let qIdx = 0;
    let matched = 0;

    for (let pIdx = start; pIdx < end && qIdx < segWords.length; pIdx++) {
      if (pageWords[pIdx] === segWords[qIdx]) {
        matched += 1;
        qIdx += 1;
      } else {
        // Allow skipping 1-2 words in quote for minor punctuation/hyphenation diffs
        for (let look = 1; look <= 2 && qIdx + look < segWords.length; look++) {
          if (pageWords[pIdx] === segWords[qIdx + look]) {
            matched += 1;
            qIdx = qIdx + look + 1;
            break;
          }
        }
      }
    }

    if (matched >= requiredMatches) {
      const prefix = pageWords.slice(0, start).join(" ");
      return { found: true, approxCharIndex: prefix.length };
    }
  }

  return { found: false, approxCharIndex: -1 };
}

export function findQuoteOnPage(
  sourceQuote: string,
  pageText: string
): { found: boolean; matchOffsetRatio: number } {
  const normPage = normalizeForMatch(pageText);
  if (!normPage) return { found: false, matchOffsetRatio: 0 };
  const pageWords = tokenizeWords(normPage);

  // Split quotes that use ellipsis (...) into independent segments
  const segments = sourceQuote
    .split(/\.\.\.|…/)
    .map((s) => s.trim())
    .filter((s) => tokenizeWords(normalizeForMatch(s)).length >= 2);

  const toCheck = segments.length > 0 ? segments : [sourceQuote];
  let firstMatchChar = -1;

  for (const seg of toCheck) {
    const res = segmentMatchesPage(seg, normPage, pageWords);
    if (!res.found) {
      return { found: false, matchOffsetRatio: 0 };
    }
    if (firstMatchChar === -1) {
      firstMatchChar = res.approxCharIndex;
    }
  }

  const ratio =
    normPage.length > 0 && firstMatchChar >= 0
      ? Math.min(1, firstMatchChar / normPage.length)
      : 0;

  return { found: true, matchOffsetRatio: ratio };
}

function normalizeNumberToken(raw: string): string {
  let clean = raw.replace(/%$/, "").trim();
  // Strip thousands commas (e.g. 1,234 or 1,234.56)
  if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(clean)) {
    clean = clean.replace(/,/g, "");
  } else if (/^\d+,\d+$/.test(clean)) {
    clean = clean.replace(/,/g, ".");
  }
  // Normalize trailing .0
  if (/^\d+\.0+$/.test(clean)) {
    clean = clean.replace(/\.0+$/, "");
  }
  return clean;
}

export function findMissingNumbers(
  claimText: string,
  sourceQuote: string,
  pageText: string
): string[] {
  const matches = claimText.match(/\b\d+(?:[.,]\d+)*%?\b/g);
  if (!matches || matches.length === 0) return [];

  const combinedRaw = `${sourceQuote}\n${pageText}`;
  const combinedNormNums = new Set<string>();
  const targetMatches = combinedRaw.match(/\b\d+(?:[.,]\d+)*%?\b/g) ?? [];
  for (const m of targetMatches) {
    combinedNormNums.add(normalizeNumberToken(m));
  }

  const missing: string[] = [];
  const seen = new Set<string>();

  for (const token of matches) {
    const norm = normalizeNumberToken(token);
    if (seen.has(norm)) continue;
    seen.add(norm);

    if (!combinedNormNums.has(norm) && !combinedRaw.includes(token.replace(/%$/, ""))) {
      missing.push(token);
    }
  }

  return missing;
}

function extractRelevantPageExcerpt(
  pageText: string,
  matchOffsetRatio: number,
  maxChars = 12_000
): string {
  if (pageText.length <= maxChars) return pageText;

  const introLen = 2_000;
  const intro = pageText.slice(0, introLen);
  const remainingBudget = maxChars - introLen - 50;
  const center = Math.floor(pageText.length * matchOffsetRatio);
  const start = Math.max(introLen, center - Math.floor(remainingBudget / 2));
  const end = Math.min(pageText.length, start + remainingBudget);
  const adjustedStart = Math.max(introLen, end - remainingBudget);

  if (adjustedStart <= introLen) {
    return pageText.slice(0, maxChars);
  }

  return `${intro}\n\n[...]\n\n${pageText.slice(adjustedStart, end)}`;
}

async function runModelVerification(
  claim: Claim,
  pageExcerpt: string
): Promise<{
  output: VerifierModelOutput;
  tokens: TokenUsage;
  modelUsed: string;
}> {
  let totalTokens: TokenUsage = { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
  let validationFeedback: string | undefined;
  let lastModel = "";

  for (let attempt = 1; attempt <= 2; attempt++) {
    const geminiRes = await generateStructuredJson({
      systemInstruction: VERIFIER_SYSTEM_INSTRUCTION,
      prompt: buildVerifierPrompt(
        claim.text,
        claim.sourceQuote,
        pageExcerpt,
        validationFeedback
      ),
      responseSchema: VERIFIER_RESPONSE_SCHEMA,
      useSearchGrounding: false,
      temperature: 0,
      seed: 0,
      timeoutMs: 25_000,
    });

    lastModel = geminiRes.modelUsed;
    totalTokens = {
      inputTokens: totalTokens.inputTokens + geminiRes.tokens.inputTokens,
      outputTokens: totalTokens.outputTokens + geminiRes.tokens.outputTokens,
      totalTokens: totalTokens.totalTokens + geminiRes.tokens.totalTokens,
    };

    let parsed: unknown;
    try {
      parsed = JSON.parse(extractJsonFromText(geminiRes.text));
    } catch (err) {
      validationFeedback = `Invalid JSON: ${
        err instanceof Error ? err.message : String(err)
      }`;
      continue;
    }

    const validated = VerifierModelOutputSchema.safeParse(parsed);
    if (!validated.success) {
      validationFeedback = validated.error.issues
        .map((i) => `${i.path.join(".") || "root"}: ${i.message}`)
        .join("; ");
      continue;
    }

    return {
      output: validated.data,
      tokens: totalTokens,
      modelUsed: lastModel,
    };
  }

  throw new Error(
    `Verifier model output failed schema validation after retry: ${validationFeedback}`
  );
}

async function verifySingleClaim(
  claim: Claim,
  pageCache: PageCache
): Promise<{
  claim: Claim;
  tokens: TokenUsage | null;
  modelUsed: string | null;
}> {
  const verifiedAt = new Date().toISOString();

  try {
    const page = await fetchPage(claim.sourceUrl, pageCache);
    if (!page.ok) {
      return {
        claim: {
          ...claim,
          status: "unchecked",
          verifierReason: `Could not verify source (${page.reason}): ${page.error}`,
          verifiedAt,
        },
        tokens: null,
        modelUsed: null,
      };
    }

    const resolvedUrl = page.finalUrl || claim.sourceUrl;

    // a) Deterministic quote check
    const quoteMatch = findQuoteOnPage(claim.sourceQuote, page.text);
    if (!quoteMatch.found) {
      return {
        claim: {
          ...claim,
          sourceUrl: resolvedUrl,
          status: "rejected",
          rejectionReason: "Quoted passage was not found on the fetched source page.",
          verifierReason: "not found on page",
          verifiedAt,
        },
        tokens: null,
        modelUsed: null,
      };
    }

    // b) Deterministic number check
    const numberFlags = findMissingNumbers(
      claim.text,
      claim.sourceQuote,
      page.text
    );
    if (numberFlags.length > 0) {
      return {
        claim: {
          ...claim,
          sourceUrl: resolvedUrl,
          status: "rejected",
          rejectionReason: `Number(s) in claim not found in source text: ${numberFlags.join(", ")}.`,
          verifierReason: `Flagged numbers not present on page: ${numberFlags.join(", ")}.`,
          verifiedAt,
        },
        tokens: null,
        modelUsed: null,
      };
    }

    // c) Model check WITHOUT search grounding, temperature 0
    const excerpt = extractRelevantPageExcerpt(
      page.text,
      quoteMatch.matchOffsetRatio
    );
    const modelRes = await runModelVerification(claim, excerpt);
    const { verdict, reason, supportingPassage } = modelRes.output;

    // d) Final status mapping
    if (verdict === "supported") {
      return {
        claim: {
          ...claim,
          sourceUrl: resolvedUrl,
          status: "verified",
          verifierReason: reason,
          supportingPassage: supportingPassage || claim.sourceQuote,
          verifiedAt,
        },
        tokens: modelRes.tokens,
        modelUsed: modelRes.modelUsed,
      };
    }

    if (verdict === "partially_supported") {
      return {
        claim: {
          ...claim,
          sourceUrl: resolvedUrl,
          status: "verified_partial",
          verifierReason: reason,
          supportingPassage: supportingPassage || claim.sourceQuote,
          verifiedAt,
        },
        tokens: modelRes.tokens,
        modelUsed: modelRes.modelUsed,
      };
    }

    return {
      claim: {
        ...claim,
        sourceUrl: resolvedUrl,
        status: "rejected",
        rejectionReason: reason,
        verifierReason: reason,
        verifiedAt,
      },
      tokens: modelRes.tokens,
      modelUsed: modelRes.modelUsed,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.warn("VerifierAgent", "Claim verification errored; marking unchecked", {
      claimId: claim.id,
      error: message,
    });
    return {
      claim: {
        ...claim,
        status: "unchecked",
        verifierReason: `Verification error: ${message}`,
        verifiedAt,
      },
      tokens: null,
      modelUsed: null,
    };
  }
}

function emptySectionCounts(): SectionVerificationCounts {
  return {
    totalClaims: 0,
    verified: 0,
    verifiedPartial: 0,
    rejected: 0,
    unchecked: 0,
  };
}

export function buildVerificationSummary(claims: Claim[]): VerificationSummary {
  const bySection: Record<ClaimSection, SectionVerificationCounts> = {
    demand: emptySectionCounts(),
    competitors: emptySectionCounts(),
    requirements: emptySectionCounts(),
    buyers: emptySectionCounts(),
  };

  let verified = 0;
  let verifiedPartial = 0;
  let rejected = 0;
  let unchecked = 0;

  for (const claim of claims) {
    const sec = bySection[claim.section];
    sec.totalClaims += 1;

    if (claim.status === "verified") {
      verified += 1;
      sec.verified += 1;
    } else if (claim.status === "verified_partial") {
      verifiedPartial += 1;
      sec.verifiedPartial += 1;
    } else if (claim.status === "rejected") {
      rejected += 1;
      sec.rejected += 1;
    } else {
      unchecked += 1;
      sec.unchecked += 1;
    }
  }

  return {
    totalClaims: claims.length,
    verified,
    verifiedPartial,
    rejected,
    unchecked,
    bySection,
  };
}

export async function runVerifierAgent(
  input: VerifierInput,
  context: VerifierContext
): Promise<AgentResult<VerifierOutput>> {
  const agentName = "VerifierAgent";
  const traceId = `trace_${crypto.randomUUID()}`;
  const startMs = Date.now();
  const startTime = new Date(startMs).toISOString();
  const claims = input.claims;

  let trace: AgentTrace = {
    id: traceId,
    runId: context.runId,
    agentName,
    startTime,
    endTime: null,
    durationMs: null,
    inputSummary: `Verify ${claims.length} claims against fetched source pages`,
    outputSummary: null,
    tokens: null,
    model: null,
    status: "running",
    attempt: 1,
    error: null,
  };

  const emitTrace = (patch: Partial<AgentTrace>) => {
    trace = { ...trace, ...patch };
    context.onTrace?.(trace);
  };

  emitTrace({ status: "running" });

  if (claims.length === 0) {
    const endMs = Date.now();
    const summary = buildVerificationSummary([]);
    emitTrace({
      status: "completed",
      endTime: new Date(endMs).toISOString(),
      durationMs: endMs - startMs,
      outputSummary: "0 claims to verify.",
    });
    return {
      ok: true,
      data: { claims: [], summary },
      trace,
    };
  }

  const pageCache = createPageCache();
  const verifiedResults: Claim[] = new Array(claims.length);
  const totalTokens: TokenUsage = {
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
  };
  let lastModel: string | null = null;
  let completedCount = 0;
  let runningVerified = 0;
  let runningPartial = 0;
  let runningRejected = 0;
  let runningUnchecked = 0;

  // Bounded claim worker pool (max 3 concurrent claim checks; LLM calls further paced by geminiQueue maxConcurrency=2)
  const MAX_CLAIM_WORKERS = 3;
  let cursor = 0;

  const worker = async () => {
    while (true) {
      const idx = cursor;
      cursor += 1;
      if (idx >= claims.length) return;

      const res = await verifySingleClaim(claims[idx], pageCache);
      verifiedResults[idx] = res.claim;
      context.onClaimVerified?.(res.claim);

      if (res.tokens) {
        totalTokens.inputTokens += res.tokens.inputTokens;
        totalTokens.outputTokens += res.tokens.outputTokens;
        totalTokens.totalTokens += res.tokens.totalTokens;
      }
      if (res.modelUsed) {
        lastModel = res.modelUsed;
      }

      completedCount += 1;
      if (res.claim.status === "verified") runningVerified += 1;
      else if (res.claim.status === "verified_partial") runningPartial += 1;
      else if (res.claim.status === "rejected") runningRejected += 1;
      else runningUnchecked += 1;

      emitTrace({
        status: "running",
        model: lastModel,
        tokens: totalTokens.totalTokens > 0 ? { ...totalTokens } : null,
        outputSummary: `Checked ${completedCount}/${claims.length} claims (${runningVerified} verified, ${runningPartial} partial, ${runningRejected} rejected, ${runningUnchecked} unchecked)`,
      });
    }
  };

  try {
    const workerCount = Math.min(MAX_CLAIM_WORKERS, claims.length);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));

    const summary = buildVerificationSummary(verifiedResults);
    const endMs = Date.now();
    const outputSummary = `${summary.totalClaims} claims researched: ${summary.verified} verified, ${summary.verifiedPartial} partially supported, ${summary.rejected} removed, ${summary.unchecked} could not be checked.`;

    emitTrace({
      status: "completed",
      endTime: new Date(endMs).toISOString(),
      durationMs: endMs - startMs,
      outputSummary,
      tokens: totalTokens.totalTokens > 0 ? totalTokens : null,
      model: lastModel,
      error: null,
    });

    return {
      ok: true,
      data: {
        claims: verifiedResults,
        summary,
      },
      trace,
    };
  } catch (err) {
    const endMs = Date.now();
    const message = err instanceof Error ? err.message : String(err);
    const agentError: AgentError = {
      code: "VERIFIER_FAILED",
      message,
      agentName,
      retryable: false,
    };
    emitTrace({
      status: "failed",
      endTime: new Date(endMs).toISOString(),
      durationMs: endMs - startMs,
      error: message,
    });
    return {
      ok: false,
      error: agentError,
      trace,
    };
  }
}
