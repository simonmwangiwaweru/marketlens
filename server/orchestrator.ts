import crypto from "node:crypto";
import { runBuyerAgent } from "./agents/buyerAgent.ts";
import { runCompetitorAgent } from "./agents/competitorAgent.ts";
import { runDemandAgent } from "./agents/demandAgent.ts";
import { runInputGuard } from "./agents/inputGuard.ts";
import { runPlannerAgent } from "./agents/planner.ts";
import { runReportWriterAgent } from "./agents/reportWriterAgent.ts";
import { runRequirementsAgent } from "./agents/requirementsAgent.ts";
import {
  buildVerificationSummary,
  runVerifierAgent,
} from "./agents/verifierAgent.ts";
import { logger } from "./lib/logger.ts";
import { saveRunRecord } from "./lib/runStore.ts";
import { sanitizeClaimForOutput } from "./lib/sanitize.ts";
import { ReportSkeletonSchema } from "./schemas/index.ts";
import type {
  AgentError,
  AgentResult,
  AgentTrace,
  Claim,
  FinalReport,
  MarketAnalysisInput,
  ReportSkeleton,
  ResearchAgentOutput,
  ResearchPlan,
  VerificationSummary,
} from "./schemas/index.ts";

const DEFAULT_RUN_TIMEOUT_MS = 300_000; // 5 minutes

function getRunTimeoutMs(): number {
  const parsed = Number(process.env.RUN_TIMEOUT_MS);
  if (Number.isFinite(parsed) && parsed >= 5_000) {
    return parsed;
  }
  return DEFAULT_RUN_TIMEOUT_MS;
}

export interface PlantedErrorTestResult {
  injected: boolean;
  caught: boolean;
  status: string;
  reason: string | null;
}

export interface OrchestratorRunOptions {
  onTrace?: (trace: AgentTrace) => void;
  onPlan?: (plan: ResearchPlan) => void;
  onClaimVerified?: (claim: Claim) => void;
  runTimeoutMs?: number;
  injectPlantedFalseClaim?: boolean;
}

export interface OrchestratorResult {
  runId: string;
  ok: boolean;
  report: ReportSkeleton;
  researchPlan: ResearchPlan | null;
  traces: AgentTrace[];
  error: AgentError | null;
  plantedErrorTest?: PlantedErrorTestResult;
}

function buildSettledErrorTrace(
  runId: string,
  agentName: string,
  reason: unknown
): { trace: AgentTrace; error: AgentError } {
  const now = new Date().toISOString();
  const message =
    reason instanceof Error ? reason.message : String(reason || "Unknown error");

  const trace: AgentTrace = {
    id: `trace_${crypto.randomUUID()}`,
    runId,
    agentName,
    startTime: now,
    endTime: now,
    durationMs: 0,
    inputSummary: "Parallel research execution",
    outputSummary: null,
    tokens: null,
    model: null,
    status: "failed",
    attempt: 1,
    error: message,
  };

  const error: AgentError = {
    code: "UNHANDLED_AGENT_REJECTION",
    message,
    agentName,
    retryable: false,
  };

  return { trace, error };
}

function collectSettledAgentResult(
  settled: PromiseSettledResult<AgentResult<ResearchAgentOutput>> | undefined,
  agentName: string,
  runId: string,
  onTrace: (trace: AgentTrace) => void,
  agentErrors: AgentError[]
): {
  ok: boolean;
  claims: ResearchAgentOutput["claims"];
  gaps: ResearchAgentOutput["gaps"];
} {
  if (!settled) {
    agentErrors.push({
      code: "RUN_TIMEOUT",
      message: `${agentName} did not finish before the run timeout.`,
      agentName,
      retryable: true,
    });
    return { ok: false, claims: [], gaps: [] };
  }

  if (settled.status === "fulfilled") {
    const res = settled.value;
    if (res.ok && res.data) {
      return {
        ok: true,
        claims: res.data.claims,
        gaps: res.data.gaps,
      };
    }
    if (res.error) {
      agentErrors.push(res.error);
    }
    return { ok: false, claims: [], gaps: [] };
  }

  const fallback = buildSettledErrorTrace(runId, agentName, settled.reason);
  onTrace(fallback.trace);
  agentErrors.push(fallback.error);
  return { ok: false, claims: [], gaps: [] };
}

async function raceWithDeadline<T>(
  promise: Promise<T>,
  deadlineMs: number
): Promise<{ timedOut: false; value: T } | { timedOut: true }> {
  const remaining = Math.max(0, deadlineMs - Date.now());
  if (remaining === 0) {
    return { timedOut: true };
  }

  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve({ timedOut: true });
      }
    }, remaining);

    promise
      .then((value) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve({ timedOut: false, value });
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve({ timedOut: true });
        }
      });
  });
}

function buildPlantedFalseClaim(rawClaims: Claim[]): {
  claim: Claim | null;
  id: string;
} {
  const id = "planted_false_claim_1";
  const donor = rawClaims.find(
    (c) =>
      c.sourceUrl.startsWith("http") &&
      c.sourceQuote.trim().length >= 8 &&
      !c.sourceQuote.includes("99.842") &&
      !c.sourceQuote.includes("1897")
  );

  if (!donor) {
    return { claim: null, id };
  }

  return {
    id,
    claim: {
      id,
      section: donor.section,
      text: "Official customs filings confirm Kenya accounted for 99.842% of all global market imports in 1897.",
      sourceUrl: donor.sourceUrl,
      sourceTitle: donor.sourceTitle,
      sourceQuote: donor.sourceQuote,
      sourceType: donor.sourceType,
      confidence: 0.92,
      status: "unverified",
    },
  };
}

export async function runMarketAnalysis(
  input: MarketAnalysisInput,
  options: OrchestratorRunOptions = {}
): Promise<OrchestratorResult> {
  const runId = `run_${crypto.randomUUID()}`;
  const reportId = `rpt_${crypto.randomUUID()}`;
  const createdAt = new Date().toISOString();
  const runTimeoutMs = options.runTimeoutMs ?? getRunTimeoutMs();
  const deadlineMs = Date.now() + runTimeoutMs;

  const traceMap = new Map<string, AgentTrace>();
  const agentErrors: AgentError[] = [];
  let timedOut = false;
  let partialRunReason: string | null = null;

  logger.info("orchestrator", "Starting MarketLens analysis run", {
    runId,
    product: input.product,
    originCountry: input.originCountry,
    targetMarket: input.targetMarket,
    businessSize: input.businessSize,
    runTimeoutMs,
  });

  const handleTrace = (trace: AgentTrace) => {
    traceMap.set(trace.id, trace);
    options.onTrace?.(trace);
  };

  // Stage 0: Honest Product & Corridor Eligibility Guard
  const guardResult = await runInputGuard(input, {
    runId,
    onTrace: handleTrace,
  });

  if (!guardResult.ok && guardResult.error) {
    agentErrors.push(guardResult.error);
    const traces = Array.from(traceMap.values());
    const report: ReportSkeleton = ReportSkeletonSchema.parse({
      reportId,
      runId,
      createdAt,
      status: "failed",
      input,
      researchPlan: null,
      executiveSummary: null,
      finalReport: null,
      timedOut: false,
      partialRunReason: null,
      sections: { demand: [], competitors: [], requirements: [], buyers: [] },
      gaps: { demand: [], competitors: [], requirements: [], buyers: [] },
      verificationSummary: null,
      agentErrors,
      traces,
    });

    return {
      runId,
      ok: false,
      report,
      researchPlan: null,
      traces,
      error: guardResult.error,
    };
  }

  // Stage 1: Planner Agent
  const plannerRace = await raceWithDeadline(
    runPlannerAgent(input, {
      runId,
      onTrace: handleTrace,
    }),
    deadlineMs
  );

  if (plannerRace.timedOut) {
    timedOut = true;
    partialRunReason = `Analysis reached the ${Math.round(
      runTimeoutMs / 1000
    )}s run timeout during planning.`;
    agentErrors.push({
      code: "RUN_TIMEOUT",
      message: partialRunReason,
      agentName: "Orchestrator",
      retryable: true,
    });

    const traces = Array.from(traceMap.values());
    const report: ReportSkeleton = ReportSkeletonSchema.parse({
      reportId,
      runId,
      createdAt,
      status: "partial_failure",
      input,
      researchPlan: null,
      executiveSummary: "Not enough verified information to summarise",
      finalReport: null,
      timedOut: true,
      partialRunReason,
      sections: { demand: [], competitors: [], requirements: [], buyers: [] },
      gaps: { demand: [], competitors: [], requirements: [], buyers: [] },
      verificationSummary: null,
      agentErrors,
      traces,
    });

    saveRunRecord({
      runId,
      reportId,
      createdAt,
      status: report.status,
      input,
      plan: null,
      claims: [],
      sections: report.sections,
      gaps: report.gaps,
      summary: null,
      finalReport: null,
      report,
      agentErrors,
      trace: traces,
    });

    return {
      runId,
      ok: false,
      report,
      researchPlan: null,
      traces,
      error: agentErrors[0],
    };
  }

  const plannerResult = plannerRace.value;
  if (!plannerResult.ok || !plannerResult.data) {
    if (plannerResult.error) {
      agentErrors.push(plannerResult.error);
    }
    const traces = Array.from(traceMap.values());
    const report: ReportSkeleton = ReportSkeletonSchema.parse({
      reportId,
      runId,
      createdAt,
      status: "failed",
      input,
      researchPlan: null,
      executiveSummary: null,
      finalReport: null,
      timedOut: false,
      partialRunReason: null,
      sections: {
        demand: [],
        competitors: [],
        requirements: [],
        buyers: [],
      },
      gaps: {
        demand: [],
        competitors: [],
        requirements: [],
        buyers: [],
      },
      verificationSummary: null,
      agentErrors,
      traces,
    });

    saveRunRecord({
      runId,
      reportId,
      createdAt,
      status: report.status,
      input,
      plan: null,
      claims: [],
      sections: report.sections,
      gaps: report.gaps,
      summary: null,
      finalReport: null,
      report,
      agentErrors,
      trace: traces,
    });

    return {
      runId,
      ok: false,
      report,
      researchPlan: null,
      traces,
      error: plannerResult.error ?? null,
    };
  }

  const researchPlan = plannerResult.data;
  options.onPlan?.(researchPlan);

  const demandTask = researchPlan.tasks.find((t) => t.category === "demand");
  const competitorTask = researchPlan.tasks.find(
    (t) => t.category === "competitors"
  );
  const requirementsTask = researchPlan.tasks.find(
    (t) => t.category === "import_requirements"
  );
  const buyerTask = researchPlan.tasks.find(
    (t) => t.category === "buyer_segments"
  );

  // Stage 2: Parallel Research Agents (track individually so partial results survive timeout)
  let demandSettled: PromiseSettledResult<AgentResult<ResearchAgentOutput>> | undefined;
  let competitorSettled: PromiseSettledResult<AgentResult<ResearchAgentOutput>> | undefined;
  let requirementsSettled: PromiseSettledResult<AgentResult<ResearchAgentOutput>> | undefined;
  let buyerSettled: PromiseSettledResult<AgentResult<ResearchAgentOutput>> | undefined;

  const trackSettled = (
    promise: Promise<AgentResult<ResearchAgentOutput>>,
    assign: (res: PromiseSettledResult<AgentResult<ResearchAgentOutput>>) => void
  ) =>
    promise
      .then((value) => {
        assign({ status: "fulfilled", value });
      })
      .catch((reason) => {
        assign({ status: "rejected", reason });
      });

  const demandPromise = demandTask
    ? runDemandAgent(
        {
          task: demandTask,
          product: input.product,
          originCountry: input.originCountry,
          targetMarket: input.targetMarket,
          businessSize: input.businessSize,
        },
        { runId, onTrace: handleTrace }
      )
    : Promise.reject(new Error("Missing demand task in ResearchPlan."));

  const competitorPromise = competitorTask
    ? runCompetitorAgent(
        {
          task: competitorTask,
          product: input.product,
          originCountry: input.originCountry,
          targetMarket: input.targetMarket,
          businessSize: input.businessSize,
        },
        { runId, onTrace: handleTrace }
      )
    : Promise.reject(new Error("Missing competitors task in ResearchPlan."));

  const requirementsPromise = requirementsTask
    ? runRequirementsAgent(
        {
          task: requirementsTask,
          product: input.product,
          originCountry: input.originCountry,
          targetMarket: input.targetMarket,
          businessSize: input.businessSize,
        },
        { runId, onTrace: handleTrace }
      )
    : Promise.reject(
        new Error("Missing import_requirements task in ResearchPlan.")
      );

  const buyerPromise = buyerTask
    ? runBuyerAgent(
        {
          task: buyerTask,
          product: input.product,
          originCountry: input.originCountry,
          targetMarket: input.targetMarket,
          businessSize: input.businessSize,
        },
        { runId, onTrace: handleTrace }
      )
    : Promise.reject(
        new Error("Missing buyer_segments task in ResearchPlan.")
      );

  const researchRace = await raceWithDeadline(
    Promise.all([
      trackSettled(demandPromise, (r) => {
        demandSettled = r;
      }),
      trackSettled(competitorPromise, (r) => {
        competitorSettled = r;
      }),
      trackSettled(requirementsPromise, (r) => {
        requirementsSettled = r;
      }),
      trackSettled(buyerPromise, (r) => {
        buyerSettled = r;
      }),
    ]),
    deadlineMs
  );

  if (researchRace.timedOut) {
    timedOut = true;
    partialRunReason = `Analysis reached the ${Math.round(
      runTimeoutMs / 1000
    )}s run timeout during parallel research. Showing partial results gathered so far.`;
    agentErrors.push({
      code: "RUN_TIMEOUT",
      message: partialRunReason,
      agentName: "Orchestrator",
      retryable: true,
    });
  }

  const demandOutcome = collectSettledAgentResult(
    demandSettled,
    "DemandAgent",
    runId,
    handleTrace,
    agentErrors
  );
  const competitorOutcome = collectSettledAgentResult(
    competitorSettled,
    "CompetitorAgent",
    runId,
    handleTrace,
    agentErrors
  );
  const requirementsOutcome = collectSettledAgentResult(
    requirementsSettled,
    "RequirementsAgent",
    runId,
    handleTrace,
    agentErrors
  );
  const buyerOutcome = collectSettledAgentResult(
    buyerSettled,
    "BuyerAgent",
    runId,
    handleTrace,
    agentErrors
  );

  const rawClaims: Claim[] = [
    ...demandOutcome.claims,
    ...competitorOutcome.claims,
    ...requirementsOutcome.claims,
    ...buyerOutcome.claims,
  ];

  // Optional planted false claim test (for eval harness)
  let plantedTestResult: PlantedErrorTestResult | undefined;
  let verifierInputClaims = rawClaims;
  let plantedClaimId: string | null = null;

  if (options.injectPlantedFalseClaim) {
    const planted = buildPlantedFalseClaim(rawClaims);
    if (planted.claim) {
      plantedClaimId = planted.id;
      verifierInputClaims = [...rawClaims, planted.claim];
    } else {
      plantedTestResult = {
        injected: false,
        caught: false,
        status: "skipped",
        reason: "No donor claim with valid http/https source URL available to inject planted claim.",
      };
    }
  }

  // Stage 3: Evidence Verifier Agent (preserving partial verified claims on timeout)
  const partialVerifiedById = new Map<string, Claim>();
  let finalClaimsWithPlanted = verifierInputClaims;

  if (verifierInputClaims.length > 0 && !timedOut) {
    const verifierRace = await raceWithDeadline(
      runVerifierAgent(
        { claims: verifierInputClaims },
        {
          runId,
          onTrace: handleTrace,
          onClaimVerified: (verifiedClaim) => {
            partialVerifiedById.set(verifiedClaim.id, verifiedClaim);
            if (verifiedClaim.id !== plantedClaimId) {
              options.onClaimVerified?.(verifiedClaim);
            }
          },
        }
      ),
      deadlineMs
    );

    if (verifierRace.timedOut) {
      timedOut = true;
      partialRunReason = `Analysis reached the ${Math.round(
        runTimeoutMs / 1000
      )}s run timeout during claim verification. Showing partial verified claims gathered so far.`;
      agentErrors.push({
        code: "RUN_TIMEOUT",
        message: partialRunReason,
        agentName: "VerifierAgent",
        retryable: true,
      });

      finalClaimsWithPlanted = verifierInputClaims.map((c) => {
        const verifiedSoFar = partialVerifiedById.get(c.id);
        if (verifiedSoFar) return verifiedSoFar;
        return {
          ...c,
          status: "unchecked" as const,
          verifierReason: "Run timed out before this claim could be verified.",
        };
      });
    } else {
      const verifierResult = verifierRace.value;
      if (verifierResult.ok && verifierResult.data) {
        finalClaimsWithPlanted = verifierResult.data.claims;
      } else if (verifierResult.error) {
        agentErrors.push(verifierResult.error);
      }
    }
  } else if (timedOut && verifierInputClaims.length > 0) {
    finalClaimsWithPlanted = verifierInputClaims.map((c) => ({
      ...c,
      status: "unchecked" as const,
      verifierReason: "Run timed out before verification started.",
    }));
  }

  // Extract planted error test outcome & remove synthetic claim from user-facing report
  if (plantedClaimId) {
    const checkedPlanted = finalClaimsWithPlanted.find(
      (c) => c.id === plantedClaimId
    );
    const status = checkedPlanted?.status ?? "unchecked";
    plantedTestResult = {
      injected: true,
      caught: status === "rejected",
      status,
      reason:
        checkedPlanted?.rejectionReason ??
        checkedPlanted?.verifierReason ??
        null,
    };
  }

  const finalClaims = finalClaimsWithPlanted
    .filter((c) => c.id !== plantedClaimId)
    .map(sanitizeClaimForOutput);

  const verificationSummary: VerificationSummary =
    buildVerificationSummary(finalClaims);

  const sections: ReportSkeleton["sections"] = {
    demand: finalClaims.filter((c) => c.section === "demand"),
    competitors: finalClaims.filter((c) => c.section === "competitors"),
    requirements: finalClaims.filter((c) => c.section === "requirements"),
    buyers: finalClaims.filter((c) => c.section === "buyers"),
  };

  const gaps: ReportSkeleton["gaps"] = {
    demand: demandOutcome.gaps,
    competitors: competitorOutcome.gaps,
    requirements: requirementsOutcome.gaps,
    buyers: buyerOutcome.gaps,
  };

  const allGaps = [
    ...gaps.demand,
    ...gaps.competitors,
    ...gaps.requirements,
    ...gaps.buyers,
  ];
  const rejectedClaims = finalClaims.filter((c) => c.status === "rejected");
  const uncheckedClaims = finalClaims.filter((c) => c.status === "unchecked");
  const verifiedOrPartialClaims = finalClaims.filter(
    (c) => c.status === "verified" || c.status === "verified_partial"
  );

  // Stage 4: ReportWriterAgent
  let finalReport: FinalReport | null = null;
  let executiveSummaryText: string | null = null;

  if (!timedOut || verifiedOrPartialClaims.length === 0) {
    const writerRace = await raceWithDeadline(
      runReportWriterAgent(
        {
          input,
          claims: verifiedOrPartialClaims,
          gaps: allGaps,
          rejectedClaims,
          uncheckedClaims,
        },
        { runId, onTrace: handleTrace }
      ),
      Math.max(deadlineMs, Date.now() + (verifiedOrPartialClaims.length === 0 ? 5_000 : 0))
    );

    if (!writerRace.timedOut && writerRace.value.ok && writerRace.value.data) {
      finalReport = writerRace.value.data;
      if (finalReport.insufficientEvidence) {
        executiveSummaryText =
          finalReport.noticeMessage ||
          "Not enough verified information to summarise";
      } else {
        executiveSummaryText = finalReport.executiveSummary
          .map((s) => s.text)
          .join(" ");
      }
    } else if (!writerRace.timedOut && writerRace.value.error) {
      agentErrors.push(writerRace.value.error);
    }
  }

  const successCount = [
    demandOutcome.ok,
    competitorOutcome.ok,
    requirementsOutcome.ok,
    buyerOutcome.ok,
  ].filter(Boolean).length;

  const reportStatus: ReportSkeleton["status"] = timedOut
    ? "partial_failure"
    : successCount === 4
      ? "completed"
      : successCount > 0
        ? "partial_failure"
        : "failed";

  const traces = Array.from(traceMap.values());
  const report: ReportSkeleton = ReportSkeletonSchema.parse({
    reportId,
    runId,
    createdAt,
    status: reportStatus,
    input,
    researchPlan,
    executiveSummary: executiveSummaryText,
    finalReport,
    timedOut,
    partialRunReason,
    sections,
    gaps,
    verificationSummary,
    agentErrors,
    traces,
  });

  saveRunRecord({
    runId,
    reportId,
    createdAt,
    status: report.status,
    input,
    plan: researchPlan,
    claims: finalClaims,
    sections,
    gaps,
    summary: verificationSummary,
    finalReport,
    report,
    agentErrors,
    trace: traces,
  });

  logger.info("orchestrator", "Completed MarketLens analysis run", {
    runId,
    status: report.status,
    timedOut,
    successCount,
    totalClaims: verificationSummary.totalClaims,
    verified: verificationSummary.verified,
    verifiedPartial: verificationSummary.verifiedPartial,
    rejected: verificationSummary.rejected,
    unchecked: verificationSummary.unchecked,
    errors: agentErrors.length,
    plantedCatch: plantedTestResult?.caught,
  });

  return {
    runId,
    ok: successCount > 0 && !timedOut,
    report,
    researchPlan,
    traces,
    error: agentErrors[0] ?? null,
    plantedErrorTest: plantedTestResult,
  };
}

export const runMarketAnalysisStage1 = runMarketAnalysis;
