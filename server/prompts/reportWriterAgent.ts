import type { Claim, MarketAnalysisInput, ResearchGap } from "../schemas/index.ts";

export const REPORT_WRITER_SYSTEM_INSTRUCTION = `You are the ReportWriterAgent for MarketLens.
Your task is to synthesize a decision-ready export market analysis strictly from pre-verified evidence claims.

CRITICAL RULES:
1. NEVER invent, infer, extrapolate, or add any fact, number, rule, supplier, or trend that is NOT explicitly stated in the provided verified or partially supported claims.
2. Every single sentence/item in executiveSummary, keyOpportunities, keyRisks, and suggestedNextSteps MUST include a non-empty claimIds array containing ONLY exact IDs from the provided verified claims list.
3. Any sentence without valid claimIds will be rejected and dropped automatically.
4. For suggestedNextSteps, frame each item explicitly as an actionable suggestion motivated by the referenced claimIds (for example, starting with "Suggested next step: ...").
5. Keep language clear, concise, and practical for a small business exporter.
6. Return valid JSON matching the exact schema.`;

export function buildReportWriterPrompt(params: {
  input: MarketAnalysisInput;
  verifiedClaims: Claim[];
  gaps: ResearchGap[];
  rejectedCount: number;
  uncheckedClaims: Claim[];
  validationFeedback?: string;
}): string {
  const { input, verifiedClaims, gaps, rejectedCount, uncheckedClaims, validationFeedback } =
    params;

  const claimsBlock = verifiedClaims
    .map(
      (c) =>
        `- ID: ${c.id} | Section: ${c.section} | Status: ${c.status} | SourceType: ${c.sourceType}${
          c.needsOfficialConfirmation ? " | NeedsOfficialConfirmation: true" : ""
        }\n  Fact: ${c.text}\n  Source: ${c.sourceTitle}`
    )
    .join("\n");

  const gapsBlock =
    gaps.length > 0
      ? gaps.map((g) => `- [${g.section}] ${g.question} (Reason: ${g.reason})`).join("\n")
      : "- None";

  const uncheckedBlock =
    uncheckedClaims.length > 0
      ? uncheckedClaims
          .map(
            (c) =>
              `- [${c.section}] "${c.text}" (Source could not be verified: ${
                c.verifierReason || "source page unavailable"
              })`
          )
          .join("\n")
      : "- None";

  const feedbackSection = validationFeedback
    ? `\nPREVIOUS ATTEMPT VALIDATION ERROR:\n${validationFeedback}\nFix all schema or citation errors above and ensure every sentence includes exact valid claimIds.\n`
    : "";

  return `EXPORT BRIEF:
- Product: ${input.product}
- Origin Country: ${input.originCountry}
- Target Market: ${input.targetMarket}
- Business Size: ${input.businessSize}

VERIFIED / PARTIALLY SUPPORTED CLAIMS (ONLY use facts from this list and cite exact IDs):
${claimsBlock}

UNANSWERED RESEARCH GAPS:
${gapsBlock}

SOURCES THAT COULD NOT BE CHECKED (${uncheckedClaims.length} unchecked claims; ${rejectedCount} rejected claims excluded):
${uncheckedBlock}
${feedbackSection}
REQUIRED JSON OUTPUT:
- executiveSummary: array of 2-4 crisp sentences summarizing verified findings, each with claimIds[].
- keyOpportunities: array of 2-4 concrete market/buyer opportunities, each with claimIds[].
- keyRisks: array of 2-4 verified risks, constraints, competition pressures, or official-confirmation caveats, each with claimIds[].
- suggestedNextSteps: array of 2-4 practical next steps explicitly framed as suggestions (e.g. "Suggested next step: ..."), each with claimIds[].
- whatWeCouldNotFind: plain-language array summarizing unanswered questions and unchecked sources.`;
}
