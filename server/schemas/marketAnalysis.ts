import { z } from "zod";

function cleanInputText(val: unknown): unknown {
  if (typeof val !== "string") return val;
  return val
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export const BUSINESS_SIZES = ["micro", "small", "medium"] as const;
export const BusinessSizeSchema = z.enum(BUSINESS_SIZES);
export type BusinessSize = z.infer<typeof BusinessSizeSchema>;

export const MarketAnalysisInputSchema = z.object({
  product: z.preprocess(
    cleanInputText,
    z
      .string()
      .min(2, "Product description must be at least 2 characters.")
      .max(200, "Product description must be 200 characters or fewer.")
  ),
  originCountry: z.preprocess(
    cleanInputText,
    z
      .string()
      .min(2, "Origin country must be at least 2 characters.")
      .max(100, "Origin country must be 100 characters or fewer.")
  ),
  targetMarket: z.preprocess(
    cleanInputText,
    z
      .string()
      .min(2, "Target market country must be at least 2 characters.")
      .max(100, "Target market country must be 100 characters or fewer.")
  ),
  businessSize: BusinessSizeSchema,
});
export type MarketAnalysisInput = z.infer<typeof MarketAnalysisInputSchema>;

export const RESEARCH_CATEGORIES = [
  "demand",
  "competitors",
  "import_requirements",
  "buyer_segments",
] as const;
export const ResearchCategorySchema = z.enum(RESEARCH_CATEGORIES);
export type ResearchCategory = z.infer<typeof ResearchCategorySchema>;

export const CLAIM_SECTIONS = [
  "demand",
  "competitors",
  "requirements",
  "buyers",
] as const;
export const ClaimSectionSchema = z.enum(CLAIM_SECTIONS);
export type ClaimSection = z.infer<typeof ClaimSectionSchema>;

export const SOURCE_TYPES = ["official", "industry", "news", "other"] as const;
export const SourceTypeSchema = z.enum(SOURCE_TYPES);
export type SourceType = z.infer<typeof SourceTypeSchema>;

export const ResearchTaskSchema = z.object({
  id: z.string().trim().min(1),
  category: ResearchCategorySchema,
  title: z.string().trim().min(3),
  objective: z.string().trim().min(10),
  questions: z
    .array(z.string().trim().min(8))
    .min(3, "Each research task must include at least 3 specific questions.")
    .max(5, "Each research task must include at most 5 specific questions."),
  targetSources: z.array(z.string().trim().min(2)).min(1).max(6),
  priority: z.enum(["high", "medium"]),
});
export type ResearchTask = z.infer<typeof ResearchTaskSchema>;

export const ResearchPlanSchema = z.object({
  planId: z.string().trim().min(1),
  createdAt: z.string().trim().min(1),
  input: MarketAnalysisInputSchema,
  summary: z.string().trim().min(15),
  tasks: z
    .array(ResearchTaskSchema)
    .length(4, "ResearchPlan must contain exactly 4 research tasks.")
    .refine(
      (tasks) => {
        const categories = new Set(tasks.map((t) => t.category));
        return RESEARCH_CATEGORIES.every((cat) => categories.has(cat));
      },
      {
        message:
          "ResearchPlan tasks must cover all 4 categories: demand, competitors, import_requirements, buyer_segments.",
      }
    ),
});
export type ResearchPlan = z.infer<typeof ResearchPlanSchema>;

export const CLAIM_STATUSES = [
  "unverified",
  "verified",
  "verified_partial",
  "rejected",
  "unchecked",
] as const;
export const ClaimStatusSchema = z.enum(CLAIM_STATUSES);
export type ClaimStatus = z.infer<typeof ClaimStatusSchema>;

export const ClaimSchema = z.object({
  id: z.string().trim().min(1),
  section: ClaimSectionSchema,
  text: z.string().trim().min(10, "Claim text must be a specific factual statement."),
  sourceUrl: z
    .string()
    .trim()
    .url("Claim sourceUrl must be a valid URL.")
    .refine(
      (url) => url.startsWith("http://") || url.startsWith("https://"),
      "Claim sourceUrl must use http or https."
    ),
  sourceTitle: z.string().trim().min(1, "Claim sourceTitle is required."),
  sourceQuote: z
    .string()
    .trim()
    .min(6, "Claim sourceQuote must contain the supporting passage."),
  sourceType: SourceTypeSchema,
  needsOfficialConfirmation: z.boolean().optional(),
  confidence: z.number().min(0).max(1),
  status: ClaimStatusSchema,
  rejectionReason: z.string().optional(),
  verifierReason: z.string().optional(),
  supportingPassage: z.string().optional(),
  verifiedAt: z.string().optional(),
});
export type Claim = z.infer<typeof ClaimSchema>;

export const VERIFIER_VERDICTS = [
  "supported",
  "partially_supported",
  "unsupported",
  "contradicted",
] as const;
export const VerifierVerdictSchema = z.enum(VERIFIER_VERDICTS);
export type VerifierVerdict = z.infer<typeof VerifierVerdictSchema>;

export const VerifierModelOutputSchema = z.object({
  verdict: VerifierVerdictSchema,
  reason: z.string().trim().min(5),
  supportingPassage: z.string().trim(),
});
export type VerifierModelOutput = z.infer<typeof VerifierModelOutputSchema>;

export const SectionVerificationCountsSchema = z.object({
  totalClaims: z.number().int().nonnegative(),
  verified: z.number().int().nonnegative(),
  verifiedPartial: z.number().int().nonnegative(),
  rejected: z.number().int().nonnegative(),
  unchecked: z.number().int().nonnegative(),
});
export type SectionVerificationCounts = z.infer<
  typeof SectionVerificationCountsSchema
>;

export const VerificationSummarySchema = z.object({
  totalClaims: z.number().int().nonnegative(),
  verified: z.number().int().nonnegative(),
  verifiedPartial: z.number().int().nonnegative(),
  rejected: z.number().int().nonnegative(),
  unchecked: z.number().int().nonnegative(),
  bySection: z.object({
    demand: SectionVerificationCountsSchema,
    competitors: SectionVerificationCountsSchema,
    requirements: SectionVerificationCountsSchema,
    buyers: SectionVerificationCountsSchema,
  }),
});
export type VerificationSummary = z.infer<typeof VerificationSummarySchema>;

export const ResearchGapSchema = z.object({
  id: z.string().trim().min(1),
  section: ClaimSectionSchema,
  question: z.string().trim().min(5),
  reason: z.string().trim().min(5),
});
export type ResearchGap = z.infer<typeof ResearchGapSchema>;

export const ResearchAgentInputSchema = z.object({
  task: ResearchTaskSchema,
  product: z.string().trim().min(2),
  originCountry: z.string().trim().min(2),
  targetMarket: z.string().trim().min(2),
  businessSize: BusinessSizeSchema.optional(),
});
export type ResearchAgentInput = z.infer<typeof ResearchAgentInputSchema>;

export const ResearchAgentOutputSchema = z.object({
  claims: z.array(ClaimSchema),
  gaps: z.array(ResearchGapSchema),
});
export type ResearchAgentOutput = z.infer<typeof ResearchAgentOutputSchema>;

export const RawResearchModelClaimSchema = z.object({
  question: z.string().optional(),
  text: z.string().trim().min(1),
  sourceUrl: z.string().optional().nullable(),
  sourceTitle: z.string().optional().nullable(),
  sourceQuote: z.string().optional().nullable(),
  sourceType: z.string().optional().nullable(),
  needsOfficialConfirmation: z.boolean().optional().nullable(),
  confidence: z.number().optional().nullable(),
});

export const RawResearchModelGapSchema = z.object({
  question: z.string().trim().min(3),
  reason: z.string().optional().nullable(),
});

export const RawResearchModelOutputSchema = z.object({
  claims: z.array(RawResearchModelClaimSchema),
  gaps: z.array(RawResearchModelGapSchema).default([]),
});
export type RawResearchModelOutput = z.infer<typeof RawResearchModelOutputSchema>;

export const TokenUsageSchema = z.object({
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  totalTokens: z.number().int().nonnegative(),
});
export type TokenUsage = z.infer<typeof TokenUsageSchema>;

export const TRACE_STATUSES = [
  "queued",
  "running",
  "retrying",
  "completed",
  "failed",
] as const;
export const TraceStatusSchema = z.enum(TRACE_STATUSES);
export type TraceStatus = z.infer<typeof TraceStatusSchema>;

export const AgentTraceSchema = z.object({
  id: z.string().trim().min(1),
  runId: z.string().trim().min(1),
  agentName: z.string().trim().min(1),
  startTime: z.string().trim().min(1),
  endTime: z.string().nullable(),
  durationMs: z.number().nonnegative().nullable(),
  inputSummary: z.string(),
  outputSummary: z.string().nullable(),
  tokens: TokenUsageSchema.nullable(),
  model: z.string().nullable(),
  status: TraceStatusSchema,
  attempt: z.number().int().min(1),
  error: z.string().nullable(),
  retryDelayMs: z.number().nonnegative().nullable().optional(),
  fallbackUsed: z.boolean().optional(),
});
export type AgentTrace = z.infer<typeof AgentTraceSchema>;

export const ReportCitedSentenceSchema = z.object({
  text: z.string().trim().min(1),
  claimIds: z.array(z.string().trim().min(1)),
});
export type ReportCitedSentence = z.infer<typeof ReportCitedSentenceSchema>;

export const ReportWriterModelOutputSchema = z.object({
  executiveSummary: z.array(ReportCitedSentenceSchema),
  keyOpportunities: z.array(ReportCitedSentenceSchema),
  keyRisks: z.array(ReportCitedSentenceSchema),
  suggestedNextSteps: z.array(ReportCitedSentenceSchema),
  whatWeCouldNotFind: z.array(z.string().trim().min(1)).default([]),
});
export type ReportWriterModelOutput = z.infer<
  typeof ReportWriterModelOutputSchema
>;

export const FinalReportSchema = z.object({
  executiveSummary: z.array(ReportCitedSentenceSchema),
  keyOpportunities: z.array(ReportCitedSentenceSchema),
  keyRisks: z.array(ReportCitedSentenceSchema),
  suggestedNextSteps: z.array(ReportCitedSentenceSchema),
  whatWeCouldNotFind: z.array(z.string()),
  insufficientEvidence: z.boolean(),
  noticeMessage: z.string().nullable().optional(),
  droppedSentencesCount: z.number().int().nonnegative().default(0),
});
export type FinalReport = z.infer<typeof FinalReportSchema>;

export const REPORT_STATUSES = [
  "planning",
  "planned",
  "researching",
  "researched",
  "verifying",
  "verified",
  "completed",
  "partial_failure",
  "failed",
] as const;
export const ReportStatusSchema = z.enum(REPORT_STATUSES);
export type ReportStatus = z.infer<typeof ReportStatusSchema>;

export const ReportSectionsSchema = z.object({
  demand: z.array(ClaimSchema),
  competitors: z.array(ClaimSchema),
  requirements: z.array(ClaimSchema),
  buyers: z.array(ClaimSchema),
});
export type ReportSections = z.infer<typeof ReportSectionsSchema>;

export const ReportGapsSchema = z.object({
  demand: z.array(ResearchGapSchema),
  competitors: z.array(ResearchGapSchema),
  requirements: z.array(ResearchGapSchema),
  buyers: z.array(ResearchGapSchema),
});
export type ReportGaps = z.infer<typeof ReportGapsSchema>;

export const AgentErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  agentName: z.string(),
  retryable: z.boolean(),
  details: z.unknown().optional(),
});
export type AgentError = z.infer<typeof AgentErrorSchema>;

export const ReportSkeletonSchema = z.object({
  reportId: z.string().trim().min(1),
  runId: z.string().trim().min(1),
  createdAt: z.string().trim().min(1),
  status: ReportStatusSchema,
  input: MarketAnalysisInputSchema,
  researchPlan: ResearchPlanSchema.nullable(),
  executiveSummary: z.string().nullable(),
  finalReport: FinalReportSchema.nullable().optional(),
  timedOut: z.boolean().optional(),
  partialRunReason: z.string().nullable().optional(),
  sections: ReportSectionsSchema,
  gaps: ReportGapsSchema,
  verificationSummary: VerificationSummarySchema.nullable(),
  agentErrors: z.array(AgentErrorSchema),
  traces: z.array(AgentTraceSchema),
});
export type ReportSkeleton = z.infer<typeof ReportSkeletonSchema>;

export interface AgentResult<T> {
  ok: boolean;
  data?: T;
  error?: AgentError;
  trace: AgentTrace;
}

export const PlannerModelOutputSchema = z.object({
  summary: z.string().trim().min(15),
  tasks: ResearchPlanSchema.shape.tasks,
});
export type PlannerModelOutput = z.infer<typeof PlannerModelOutputSchema>;

export const EvalPairSchema = MarketAnalysisInputSchema.extend({
  id: z.string().trim().min(1),
});
export type EvalPair = z.infer<typeof EvalPairSchema>;

export const EvalPairResultSchema = z.object({
  pairId: z.string(),
  runId: z.string().nullable(),
  product: z.string(),
  originCountry: z.string(),
  targetMarket: z.string(),
  businessSize: BusinessSizeSchema,
  status: z.enum(["completed", "partial_failure", "failed", "error"]),
  claimsResearched: z.number().int().nonnegative(),
  verified: z.number().int().nonnegative(),
  verifiedPartial: z.number().int().nonnegative(),
  rejected: z.number().int().nonnegative(),
  unchecked: z.number().int().nonnegative(),
  gaps: z.number().int().nonnegative(),
  sourceTypes: z.object({
    official: z.number().int().nonnegative(),
    industry: z.number().int().nonnegative(),
    news: z.number().int().nonnegative(),
    other: z.number().int().nonnegative(),
  }),
  runtimeMs: z.number().nonnegative(),
  agentFailures: z.number().int().nonnegative(),
  retries: z.number().int().nonnegative(),
  fallbackUses: z.number().int().nonnegative(),
  plantedErrorTest: z.object({
    injected: z.boolean(),
    caught: z.boolean(),
    status: z.string(),
    reason: z.string().nullable(),
  }),
  error: z.string().nullable(),
  completedAt: z.string(),
});
export type EvalPairResult = z.infer<typeof EvalPairResultSchema>;

export const EvalRunResultSchema = z.object({
  evalId: z.string(),
  status: z.enum(["running", "completed", "failed"]),
  startedAt: z.string(),
  updatedAt: z.string(),
  completedAt: z.string().nullable(),
  totalPairs: z.number().int().nonnegative(),
  completedPairs: z.number().int().nonnegative(),
  failedPairs: z.number().int().nonnegative(),
  results: z.array(EvalPairResultSchema),
  totals: z.object({
    claimsResearched: z.number().int().nonnegative(),
    verified: z.number().int().nonnegative(),
    verifiedPartial: z.number().int().nonnegative(),
    rejected: z.number().int().nonnegative(),
    unchecked: z.number().int().nonnegative(),
    gaps: z.number().int().nonnegative(),
    pctVerified: z.number().min(0).max(100),
    pctVerifiedPartial: z.number().min(0).max(100),
    pctRejected: z.number().min(0).max(100),
    pctUnchecked: z.number().min(0).max(100),
    agentFailures: z.number().int().nonnegative(),
    retries: z.number().int().nonnegative(),
    fallbackUses: z.number().int().nonnegative(),
    plantedInjected: z.number().int().nonnegative(),
    plantedCaught: z.number().int().nonnegative(),
    plantedCatchRatePct: z.number().min(0).max(100),
  }),
});
export type EvalRunResult = z.infer<typeof EvalRunResultSchema>;

export const JSON_SCHEMAS = {
  ResearchPlan: {
    type: "object",
    required: ["planId", "createdAt", "input", "summary", "tasks"],
  },
  Claim: {
    type: "object",
    required: [
      "id",
      "section",
      "text",
      "sourceUrl",
      "sourceTitle",
      "sourceQuote",
      "sourceType",
      "confidence",
      "status",
    ],
    properties: {
      id: { type: "string" },
      section: {
        type: "string",
        enum: ["demand", "competitors", "requirements", "buyers"],
      },
      text: { type: "string" },
      sourceUrl: { type: "string", format: "uri" },
      sourceTitle: { type: "string" },
      sourceQuote: { type: "string" },
      sourceType: {
        type: "string",
        enum: ["official", "industry", "news", "other"],
      },
      needsOfficialConfirmation: { type: "boolean" },
      confidence: { type: "number", minimum: 0, maximum: 1 },
      status: {
        type: "string",
        enum: [
          "unverified",
          "verified",
          "verified_partial",
          "rejected",
          "unchecked",
        ],
      },
      rejectionReason: { type: "string" },
      verifierReason: { type: "string" },
      supportingPassage: { type: "string" },
      verifiedAt: { type: "string", format: "date-time" },
    },
  },
  FinalReport: {
    type: "object",
    required: [
      "executiveSummary",
      "keyOpportunities",
      "keyRisks",
      "suggestedNextSteps",
      "whatWeCouldNotFind",
      "insufficientEvidence",
    ],
  },
  VerificationSummary: {
    type: "object",
    required: [
      "totalClaims",
      "verified",
      "verifiedPartial",
      "rejected",
      "unchecked",
      "bySection",
    ],
  },
  AgentTrace: {
    type: "object",
    required: [
      "id",
      "runId",
      "agentName",
      "startTime",
      "endTime",
      "durationMs",
      "inputSummary",
      "outputSummary",
      "tokens",
      "model",
      "status",
      "attempt",
      "error",
    ],
  },
} as const;
