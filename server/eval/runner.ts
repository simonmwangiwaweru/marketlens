import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { FALLBACK_MODEL } from "../lib/gemini.ts";
import { logger } from "../lib/logger.ts";
import { runMarketAnalysis } from "../orchestrator.ts";
import {
  EvalPairSchema,
  EvalRunResultSchema,
} from "../schemas/index.ts";
import type {
  AgentTrace,
  Claim,
  EvalPair,
  EvalPairResult,
  EvalRunResult,
} from "../schemas/index.ts";

const DATA_DIR = path.resolve(
  process.env.DATA_DIR?.trim() ||
    (process.env.VERCEL
      ? "/tmp/marketlens-data"
      : path.resolve(process.cwd(), "data"))
);
const EVAL_LATEST_PATH = path.join(DATA_DIR, "eval-latest.json");
const PAIRS_PATH = path.resolve(process.cwd(), "server", "eval", "pairs.json");

let activeEvalPromise: Promise<EvalRunResult> | null = null;
let latestEvalState: EvalRunResult | null = null;

function ensureDataDir(): void {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

function loadPairs(): EvalPair[] {
  const raw = fs.readFileSync(PAIRS_PATH, "utf8");
  const parsed = JSON.parse(raw) as unknown[];
  return parsed.map((p) => EvalPairSchema.parse(p));
}

function saveEvalToDisk(evalResult: EvalRunResult): void {
  try {
    ensureDataDir();
    const tmp = `${EVAL_LATEST_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(evalResult, null, 2), "utf8");
    fs.renameSync(tmp, EVAL_LATEST_PATH);
  } catch (err) {
    logger.warn("evalRunner", "Failed to save eval-latest.json", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

export function getLatestEvalResult(): EvalRunResult | null {
  if (latestEvalState) return latestEvalState;
  try {
    if (!fs.existsSync(EVAL_LATEST_PATH)) return null;
    const raw = fs.readFileSync(EVAL_LATEST_PATH, "utf8");
    if (!raw.trim()) return null;
    const parsed = EvalRunResultSchema.safeParse(JSON.parse(raw));
    if (parsed.success) {
      // If a previous server restarted mid-run, mark status cleanly as completed/resumable
      latestEvalState = parsed.data;
      return latestEvalState;
    }
  } catch (err) {
    logger.warn("evalRunner", "Failed to read eval-latest.json", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
  return null;
}

export function isEvalRunning(): boolean {
  return activeEvalPromise !== null;
}

function computeAggregateTotals(results: EvalPairResult[]): EvalRunResult["totals"] {
  let claimsResearched = 0;
  let verified = 0;
  let verifiedPartial = 0;
  let rejected = 0;
  let unchecked = 0;
  let gaps = 0;
  let agentFailures = 0;
  let retries = 0;
  let fallbackUses = 0;
  let plantedInjected = 0;
  let plantedCaught = 0;

  for (const r of results) {
    claimsResearched += r.claimsResearched;
    verified += r.verified;
    verifiedPartial += r.verifiedPartial;
    rejected += r.rejected;
    unchecked += r.unchecked;
    gaps += r.gaps;
    agentFailures += r.agentFailures;
    retries += r.retries;
    fallbackUses += r.fallbackUses;
    if (r.plantedErrorTest.injected) plantedInjected += 1;
    if (r.plantedErrorTest.caught) plantedCaught += 1;
  }

  const pct = (part: number, whole: number) =>
    whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;

  return {
    claimsResearched,
    verified,
    verifiedPartial,
    rejected,
    unchecked,
    gaps,
    pctVerified: pct(verified, claimsResearched),
    pctVerifiedPartial: pct(verifiedPartial, claimsResearched),
    pctRejected: pct(rejected, claimsResearched),
    pctUnchecked: pct(unchecked, claimsResearched),
    agentFailures,
    retries,
    fallbackUses,
    plantedInjected,
    plantedCaught,
    plantedCatchRatePct: pct(plantedCaught, plantedInjected),
  };
}

function countSourceTypes(claims: Claim[]): EvalPairResult["sourceTypes"] {
  const breakdown = { official: 0, industry: 0, news: 0, other: 0 };
  for (const claim of claims) {
    breakdown[claim.sourceType] += 1;
  }
  return breakdown;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function executePair(pair: EvalPair): Promise<EvalPairResult> {
  const startMs = Date.now();
  const retryEventsSeen = new Set<string>();
  const finalTraces = new Map<string, AgentTrace>();

  try {
    const result = await runMarketAnalysis(
      {
        product: pair.product,
        originCountry: pair.originCountry,
        targetMarket: pair.targetMarket,
        businessSize: pair.businessSize,
      },
      {
        injectPlantedFalseClaim: true,
        onTrace: (trace) => {
          finalTraces.set(trace.id, trace);
          if (trace.status === "retrying") {
            retryEventsSeen.add(`${trace.id}:${trace.attempt}:${trace.error ?? ""}`);
          }
        },
      }
    );

    const runtimeMs = Date.now() - startMs;
    const allClaims: Claim[] = [
      ...result.report.sections.demand,
      ...result.report.sections.competitors,
      ...result.report.sections.requirements,
      ...result.report.sections.buyers,
    ];
    const summary = result.report.verificationSummary;
    const totalGaps =
      result.report.gaps.demand.length +
      result.report.gaps.competitors.length +
      result.report.gaps.requirements.length +
      result.report.gaps.buyers.length;

    const traces = result.traces.length > 0 ? result.traces : Array.from(finalTraces.values());
    const agentFailures = traces.filter((t) => t.status === "failed").length;
    const fallbackUses = traces.filter(
      (t) =>
        t.fallbackUsed ||
        t.model === FALLBACK_MODEL ||
        Boolean(t.outputSummary?.includes("Fallback model"))
    ).length;
    const validationRetries = traces.reduce(
      (sum, t) => sum + Math.max(0, t.attempt - 1),
      0
    );
    const retries = Math.max(validationRetries, retryEventsSeen.size);

    const status: EvalPairResult["status"] =
      result.report.status === "failed"
        ? "failed"
        : result.report.status === "partial_failure"
          ? "partial_failure"
          : "completed";

    return {
      pairId: pair.id,
      runId: result.runId,
      product: pair.product,
      originCountry: pair.originCountry,
      targetMarket: pair.targetMarket,
      businessSize: pair.businessSize,
      status,
      claimsResearched: summary?.totalClaims ?? allClaims.length,
      verified: summary?.verified ?? 0,
      verifiedPartial: summary?.verifiedPartial ?? 0,
      rejected: summary?.rejected ?? 0,
      unchecked: summary?.unchecked ?? 0,
      gaps: totalGaps,
      sourceTypes: countSourceTypes(allClaims),
      runtimeMs,
      agentFailures,
      retries,
      fallbackUses,
      plantedErrorTest: result.plantedErrorTest ?? {
        injected: false,
        caught: false,
        status: "skipped",
        reason: null,
      },
      error: result.error?.message ?? null,
      completedAt: new Date().toISOString(),
    };
  } catch (err) {
    const runtimeMs = Date.now() - startMs;
    const message = err instanceof Error ? err.message : String(err);
    logger.error("evalRunner", "Evaluation pair crashed; continuing harness", {
      pairId: pair.id,
      error: message,
    });

    return {
      pairId: pair.id,
      runId: null,
      product: pair.product,
      originCountry: pair.originCountry,
      targetMarket: pair.targetMarket,
      businessSize: pair.businessSize,
      status: "error",
      claimsResearched: 0,
      verified: 0,
      verifiedPartial: 0,
      rejected: 0,
      unchecked: 0,
      gaps: 0,
      sourceTypes: { official: 0, industry: 0, news: 0, other: 0 },
      runtimeMs,
      agentFailures: 1,
      retries: retryEventsSeen.size,
      fallbackUses: 0,
      plantedErrorTest: {
        injected: false,
        caught: false,
        status: "error",
        reason: message,
      },
      error: message,
      completedAt: new Date().toISOString(),
    };
  }
}

export function startEvalRun(options: { resume?: boolean } = {}): {
  started: boolean;
  evalResult: EvalRunResult;
} {
  if (activeEvalPromise && latestEvalState) {
    return { started: false, evalResult: latestEvalState };
  }

  const pairs = loadPairs();
  const existing = options.resume ? getLatestEvalResult() : null;
  const canResume =
    Boolean(options.resume && existing) &&
    existing!.results.length < pairs.length;

  const existingResults = canResume ? [...existing!.results] : [];
  const completedPairIds = new Set(
    existingResults
      .filter((r) => r.status !== "error")
      .map((r) => r.pairId)
  );
  const retainedResults = existingResults.filter((r) =>
    completedPairIds.has(r.pairId)
  );

  const now = new Date().toISOString();
  const initial: EvalRunResult = {
    evalId: canResume ? existing!.evalId : `eval_${crypto.randomUUID()}`,
    status: "running",
    startedAt: canResume ? existing!.startedAt : now,
    updatedAt: now,
    completedAt: null,
    totalPairs: pairs.length,
    completedPairs: retainedResults.length,
    failedPairs: retainedResults.filter(
      (r) => r.status === "failed" || r.status === "error"
    ).length,
    results: retainedResults,
    totals: computeAggregateTotals(retainedResults),
  };

  latestEvalState = initial;
  saveEvalToDisk(initial);

  const delayMs = Math.max(
    0,
    Number(process.env.EVAL_PAIR_DELAY_MS ?? 1500) || 0
  );

  activeEvalPromise = (async () => {
    try {
      const results = [...retainedResults];
      for (let i = 0; i < pairs.length; i++) {
        const pair = pairs[i];
        if (completedPairIds.has(pair.id)) {
          continue;
        }

        const pairResult = await executePair(pair);
        results.push(pairResult);

        const updated: EvalRunResult = {
          ...initial,
          status: "running",
          updatedAt: new Date().toISOString(),
          completedPairs: results.length,
          failedPairs: results.filter(
            (r) => r.status === "failed" || r.status === "error"
          ).length,
          results: [...results],
          totals: computeAggregateTotals(results),
        };
        latestEvalState = updated;
        saveEvalToDisk(updated);

        if (i < pairs.length - 1 && delayMs > 0) {
          await sleep(delayMs);
        }
      }

      const doneAt = new Date().toISOString();
      const finished: EvalRunResult = {
        ...initial,
        status: "completed",
        updatedAt: doneAt,
        completedAt: doneAt,
        completedPairs: results.length,
        failedPairs: results.filter(
          (r) => r.status === "failed" || r.status === "error"
        ).length,
        results,
        totals: computeAggregateTotals(results),
      };
      latestEvalState = finished;
      saveEvalToDisk(finished);
      return finished;
    } catch (err) {
      const failAt = new Date().toISOString();
      const failedState: EvalRunResult = {
        ...(latestEvalState ?? initial),
        status: "failed",
        updatedAt: failAt,
        completedAt: failAt,
      };
      latestEvalState = failedState;
      saveEvalToDisk(failedState);
      logger.error("evalRunner", "Eval harness encountered unexpected failure", {
        error: err instanceof Error ? err.message : String(err),
      });
      return failedState;
    } finally {
      activeEvalPromise = null;
    }
  })();

  return { started: true, evalResult: initial };
}
