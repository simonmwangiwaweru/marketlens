export type BusinessSize = "micro" | "small" | "medium";

export interface MarketAnalysisInput {
  product: string;
  originCountry: string;
  targetMarket: string;
  businessSize: BusinessSize;
}

export type ResearchCategory =
  | "demand"
  | "competitors"
  | "import_requirements"
  | "buyer_segments";

export type ClaimSection =
  | "demand"
  | "competitors"
  | "requirements"
  | "buyers";

export type SourceType = "official" | "industry" | "news" | "other";

export interface ResearchTask {
  id: string;
  category: ResearchCategory;
  title: string;
  objective: string;
  questions: string[];
  targetSources: string[];
  priority: "high" | "medium";
}

export interface ResearchPlan {
  planId: string;
  createdAt: string;
  input: MarketAnalysisInput;
  summary: string;
  tasks: ResearchTask[];
}

export type ClaimStatus =
  | "unverified"
  | "verified"
  | "verified_partial"
  | "rejected"
  | "unchecked";

export interface Claim {
  id: string;
  section: ClaimSection;
  text: string;
  sourceUrl: string;
  sourceTitle: string;
  sourceQuote: string;
  sourceType: SourceType;
  needsOfficialConfirmation?: boolean;
  confidence: number;
  status: ClaimStatus;
  rejectionReason?: string;
  verifierReason?: string;
  supportingPassage?: string;
  verifiedAt?: string;
}

export interface SectionVerificationCounts {
  totalClaims: number;
  verified: number;
  verifiedPartial: number;
  rejected: number;
  unchecked: number;
}

export interface VerificationSummary {
  totalClaims: number;
  verified: number;
  verifiedPartial: number;
  rejected: number;
  unchecked: number;
  bySection: {
    demand: SectionVerificationCounts;
    competitors: SectionVerificationCounts;
    requirements: SectionVerificationCounts;
    buyers: SectionVerificationCounts;
  };
}

export interface ResearchGap {
  id: string;
  section: ClaimSection;
  question: string;
  reason: string;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export type TraceStatus =
  | "queued"
  | "running"
  | "retrying"
  | "completed"
  | "failed";

export interface AgentTrace {
  id: string;
  runId: string;
  agentName: string;
  startTime: string;
  endTime: string | null;
  durationMs: number | null;
  inputSummary: string;
  outputSummary: string | null;
  tokens: TokenUsage | null;
  model: string | null;
  status: TraceStatus;
  attempt: number;
  error: string | null;
  retryDelayMs?: number | null;
  fallbackUsed?: boolean;
}

export interface ReportCitedSentence {
  text: string;
  claimIds: string[];
}

export interface FinalReport {
  executiveSummary: ReportCitedSentence[];
  keyOpportunities: ReportCitedSentence[];
  keyRisks: ReportCitedSentence[];
  suggestedNextSteps: ReportCitedSentence[];
  whatWeCouldNotFind: string[];
  insufficientEvidence: boolean;
  noticeMessage?: string | null;
  droppedSentencesCount?: number;
}

export type ReportStatus =
  | "planning"
  | "planned"
  | "researching"
  | "researched"
  | "verifying"
  | "verified"
  | "completed"
  | "partial_failure"
  | "failed";

export interface AgentError {
  code: string;
  message: string;
  agentName: string;
  retryable: boolean;
  details?: unknown;
}

export interface ReportSkeleton {
  reportId: string;
  runId: string;
  createdAt: string;
  status: ReportStatus;
  input: MarketAnalysisInput;
  researchPlan: ResearchPlan | null;
  executiveSummary: string | null;
  finalReport?: FinalReport | null;
  timedOut?: boolean;
  partialRunReason?: string | null;
  sections: {
    demand: Claim[];
    competitors: Claim[];
    requirements: Claim[];
    buyers: Claim[];
  };
  gaps: {
    demand: ResearchGap[];
    competitors: ResearchGap[];
    requirements: ResearchGap[];
    buyers: ResearchGap[];
  };
  verificationSummary: VerificationSummary | null;
  agentErrors: AgentError[];
  traces: AgentTrace[];
}

export interface OrchestratorResult {
  runId: string;
  ok: boolean;
  report: ReportSkeleton;
  researchPlan: ResearchPlan | null;
  traces: AgentTrace[];
  error: AgentError | null;
}

export interface RunHistoryItem {
  runId: string;
  reportId: string;
  createdAt: string;
  status: ReportStatus;
  input: MarketAnalysisInput;
  summary: VerificationSummary | null;
}

export interface StoredRunRecord {
  runId: string;
  reportId: string;
  createdAt: string;
  status: ReportStatus;
  input: MarketAnalysisInput;
  plan: ResearchPlan | null;
  claims: Claim[];
  sections: ReportSkeleton["sections"];
  gaps: ReportSkeleton["gaps"];
  summary: VerificationSummary | null;
  finalReport?: FinalReport | null;
  report?: ReportSkeleton;
  agentErrors: AgentError[];
  trace: AgentTrace[];
}

export interface EvalPairResult {
  pairId: string;
  runId: string | null;
  product: string;
  originCountry: string;
  targetMarket: string;
  businessSize: BusinessSize;
  status: "completed" | "partial_failure" | "failed" | "error";
  claimsResearched: number;
  verified: number;
  verifiedPartial: number;
  rejected: number;
  unchecked: number;
  gaps: number;
  sourceTypes: {
    official: number;
    industry: number;
    news: number;
    other: number;
  };
  runtimeMs: number;
  agentFailures: number;
  retries: number;
  fallbackUses: number;
  plantedErrorTest: {
    injected: boolean;
    caught: boolean;
    status: string;
    reason: string | null;
  };
  error: string | null;
  completedAt: string;
}

export interface EvalRunResult {
  evalId: string;
  status: "running" | "completed" | "failed";
  startedAt: string;
  updatedAt: string;
  completedAt: string | null;
  totalPairs: number;
  completedPairs: number;
  failedPairs: number;
  results: EvalPairResult[];
  totals: {
    claimsResearched: number;
    verified: number;
    verifiedPartial: number;
    rejected: number;
    unchecked: number;
    gaps: number;
    pctVerified: number;
    pctVerifiedPartial: number;
    pctRejected: number;
    pctUnchecked: number;
    agentFailures: number;
    retries: number;
    fallbackUses: number;
    plantedInjected: number;
    plantedCaught: number;
    plantedCatchRatePct: number;
  };
}

export interface HealthInfo {
  ok: boolean;
  status: string;
  service: string;
  stage: number;
  models: {
    primary: string;
    fallback: string;
  };
  persistence: {
    primary: "firestore" | "json_file";
    dataDir: string;
  };
  timestamp: string;
}

export function safeHttpUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    // invalid URL
  }
  return "#";
}

export function sanitizeDisplayText(raw: string): string {
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/<[^>]*>/g, "")
    .trim();
}

export const DEMO_INPUT: MarketAnalysisInput = {
  product: "Kenyan spices and blends",
  originCountry: "Kenya",
  targetMarket: "United Arab Emirates",
  businessSize: "small",
};

export const CATEGORY_LABELS: Record<ResearchCategory, string> = {
  demand: "Market Demand",
  competitors: "Competitive Landscape",
  import_requirements: "Import Requirements",
  buyer_segments: "Buyer Segments",
};

export const SECTION_LABELS: Record<ClaimSection, string> = {
  demand: "Demand",
  competitors: "Competitors",
  requirements: "Import requirements",
  buyers: "Buyer segments",
};
