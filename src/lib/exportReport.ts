import type { Claim, ReportCitedSentence, ReportSkeleton } from "../types/marketlens";
import { SECTION_LABELS } from "../types/marketlens";

function formatCitedSentencesMarkdown(items: ReportCitedSentence[]): string[] {
  return items.map((item) => `- ${item.text} [${item.claimIds.join(", ")}]`);
}

export function buildReportMarkdown(report: ReportSkeleton): string {
  const lines: string[] = [];
  const runDate = new Date(report.createdAt).toLocaleString();
  const summary = report.verificationSummary;

  lines.push(`# MarketLens Export Market Report — ${report.input.product}`);
  lines.push("");
  lines.push(`- **Origin Country:** ${report.input.originCountry}`);
  lines.push(`- **Target Market:** ${report.input.targetMarket}`);
  lines.push(`- **Business Size:** ${report.input.businessSize}`);
  lines.push(`- **Run Date & Time:** ${runDate}`);
  lines.push(`- **Run ID:** ${report.runId}`);
  lines.push(`- **Report Status:** ${report.status}${report.timedOut ? " (partial timeout)" : ""}`);
  lines.push("");
  lines.push("> **Notice:** Import requirements should be confirmed with the official authority before shipping.");
  lines.push("");

  lines.push("## Verification Summary");
  if (summary) {
    const pct =
      summary.totalClaims > 0
        ? Math.round((summary.verified / summary.totalClaims) * 100)
        : 0;
    lines.push(
      `- **Claims Researched:** ${summary.totalClaims} (${pct}% fully verified)`
    );
    lines.push(`- **Verified:** ${summary.verified}`);
    lines.push(`- **Partially Supported:** ${summary.verifiedPartial}`);
    lines.push(`- **Removed:** ${summary.rejected}`);
    lines.push(`- **Could Not Be Checked:** ${summary.unchecked}`);
  } else {
    lines.push("Verification summary unavailable.");
  }
  lines.push("");

  const fr = report.finalReport;

  lines.push("## Executive Summary");
  if (fr && fr.insufficientEvidence) {
    lines.push(fr.noticeMessage || "Not enough verified information to summarise");
  } else if (fr && fr.executiveSummary.length > 0) {
    lines.push(...formatCitedSentencesMarkdown(fr.executiveSummary));
  } else if (report.executiveSummary) {
    lines.push(report.executiveSummary);
  } else {
    lines.push("Not enough verified information to summarise");
  }
  lines.push("");

  if (fr && fr.keyOpportunities.length > 0) {
    lines.push("## Key Opportunities");
    lines.push(...formatCitedSentencesMarkdown(fr.keyOpportunities));
    lines.push("");
  }

  if (fr && fr.keyRisks.length > 0) {
    lines.push("## Key Risks");
    lines.push(...formatCitedSentencesMarkdown(fr.keyRisks));
    lines.push("");
  }

  const sectionOrder: Array<keyof ReportSkeleton["sections"]> = [
    "demand",
    "competitors",
    "requirements",
    "buyers",
  ];

  lines.push("## Verified Evidence Sections");
  lines.push("");

  for (const key of sectionOrder) {
    lines.push(`### ${SECTION_LABELS[key]}`);
    const kept = report.sections[key].filter(
      (c) => c.status === "verified" || c.status === "verified_partial"
    );
    if (kept.length === 0) {
      lines.push("No verified or partially supported claims in this section.");
    } else {
      for (const claim of kept) {
        const passage = claim.supportingPassage || claim.sourceQuote;
        lines.push(`- **[${claim.id}] (${claim.status}, ${claim.sourceType}, ${Math.round(claim.confidence * 100)}% conf):** ${claim.text}`);
        lines.push(`  - Source: ${claim.sourceTitle}`);
        lines.push(`  - URL: ${claim.sourceUrl}`);
        lines.push(`  - Supporting passage: "${passage}"`);
      }
    }
    lines.push("");
  }

  if (fr && fr.suggestedNextSteps.length > 0) {
    lines.push("## Suggested Next Steps");
    lines.push(...formatCitedSentencesMarkdown(fr.suggestedNextSteps));
    lines.push("");
  }

  if (fr && fr.whatWeCouldNotFind.length > 0) {
    lines.push("## What We Could Not Find");
    for (const item of fr.whatWeCouldNotFind) {
      lines.push(`- ${item}`);
    }
    lines.push("");
  }

  const allClaims: Claim[] = [
    ...report.sections.demand,
    ...report.sections.competitors,
    ...report.sections.requirements,
    ...report.sections.buyers,
  ];
  const removed = allClaims.filter((c) => c.status === "rejected");
  const unchecked = allClaims.filter((c) => c.status === "unchecked");

  lines.push(`## Removed Claims (${removed.length})`);
  if (removed.length === 0) {
    lines.push("No claims were removed during verification.");
  } else {
    for (const claim of removed) {
      lines.push(`- **[${claim.id}] (${SECTION_LABELS[claim.section]}):** ${claim.text}`);
      lines.push(
        `  - Reason: ${
          claim.rejectionReason ||
          claim.verifierReason ||
          "Did not pass source verification."
        }`
      );
      lines.push(`  - URL: ${claim.sourceUrl}`);
    }
  }
  lines.push("");

  lines.push(`## Could Not Be Checked (${unchecked.length})`);
  if (unchecked.length === 0) {
    lines.push("All discovered source pages were reachable and checked.");
  } else {
    for (const claim of unchecked) {
      lines.push(`- **[${claim.id}] (${SECTION_LABELS[claim.section]}):** ${claim.text}`);
      lines.push(
        `  - Reason: ${claim.verifierReason || "Source page unavailable or unreadable."}`
      );
      lines.push(`  - URL: ${claim.sourceUrl}`);
    }
  }
  lines.push("");

  return lines.join("\n");
}

export function slugifyFilename(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "report";
}

export function downloadTextFile(
  filename: string,
  content: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 500);
}
