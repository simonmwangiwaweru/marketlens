import { jsPDF } from "jspdf";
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

function toPdfAscii(raw: string): string {
  return raw
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2192/g, "->")
    .replace(/\u2022/g, "*")
    .replace(/\u00a0/g, " ")
    .replace(/[^\x20-\x7E\n]/g, " ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

export function downloadReportPdf(report: ReportSkeleton): void {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;
  const bottomLimit = pageHeight - 18;
  let y = 0;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > bottomLimit) {
      doc.addPage();
      y = 18;
    }
  };

  const drawWrapped = (
    text: string,
    x: number,
    maxWidth: number,
    lineHeight: number,
    options?: { fontSize?: number; bold?: boolean; italic?: boolean; color?: [number, number, number] }
  ) => {
    const clean = toPdfAscii(text);
    if (!clean) return;
    doc.setFont("helvetica", options?.bold ? "bold" : options?.italic ? "italic" : "normal");
    doc.setFontSize(options?.fontSize ?? 10);
    if (options?.color) {
      doc.setTextColor(...options.color);
    } else {
      doc.setTextColor(32, 34, 44);
    }
    const lines = doc.splitTextToSize(clean, maxWidth) as string[];
    for (const line of lines) {
      ensureSpace(lineHeight + 1);
      doc.text(line, x, y);
      y += lineHeight;
    }
  };

  const drawSectionHeading = (title: string) => {
    ensureSpace(14);
    y += 4;
    doc.setDrawColor(229, 67, 42);
    doc.setLineWidth(0.6);
    doc.line(margin, y, margin + 12, y);
    y += 5;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(18, 18, 24);
    doc.text(toPdfAscii(title), margin, y);
    y += 6;
  };

  // Dark editorial header block
  doc.setFillColor(18, 18, 24);
  doc.rect(0, 0, pageWidth, 40, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(200, 242, 58);
  doc.text("MARKETLENS  |  SOURCE-CHECKED EXPORT BRIEF", margin, 12);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.setTextColor(255, 255, 255);
  const titleLines = doc.splitTextToSize(toPdfAscii(report.input.product), contentWidth) as string[];
  doc.text(titleLines[0] || "Export Market Brief", margin, 22);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(196, 199, 212);
  const summaryMeta = report.verificationSummary
    ? `${report.verificationSummary.verified}/${report.verificationSummary.totalClaims} claims verified`
    : report.status;
  doc.text(
    toPdfAscii(
      `${report.input.originCountry} -> ${report.input.targetMarket}  |  ${report.input.businessSize} business  |  ${new Date(report.createdAt).toLocaleDateString()}  |  ${summaryMeta}`
    ),
    margin,
    31
  );

  y = 48;

  // Mandatory official authority confirmation banner
  const noticeText =
    "Official Notice: Import requirements should be confirmed with the official customs or food authority before shipping.";
  doc.setFillColor(254, 249, 235);
  doc.setDrawColor(232, 185, 72);
  doc.setLineWidth(0.35);
  doc.roundedRect(margin, y, contentWidth, 12, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.8);
  doc.setTextColor(138, 90, 8);
  const noticeLines = doc.splitTextToSize(noticeText, contentWidth - 8) as string[];
  doc.text(noticeLines, margin + 4, y + 5.2);
  y += 18;

  const fr = report.finalReport;

  // Executive Summary
  drawSectionHeading("Executive Summary");
  if (fr && fr.insufficientEvidence) {
    drawWrapped(
      fr.noticeMessage || "Not enough verified information to summarise.",
      margin,
      contentWidth,
      5.2,
      { fontSize: 10 }
    );
  } else if (fr && fr.executiveSummary.length > 0) {
    for (const item of fr.executiveSummary) {
      const cites = item.claimIds.length ? ` [${item.claimIds.join(", ")}]` : "";
      drawWrapped(`* ${item.text}${cites}`, margin, contentWidth, 5, { fontSize: 10 });
      y += 1.5;
    }
  } else if (report.executiveSummary) {
    drawWrapped(report.executiveSummary, margin, contentWidth, 5, { fontSize: 10 });
  } else {
    drawWrapped("Not enough verified information to summarise.", margin, contentWidth, 5, {
      fontSize: 10,
    });
  }

  const drawBulletSection = (title: string, items?: ReportCitedSentence[]) => {
    if (!items || items.length === 0) return;
    drawSectionHeading(title);
    for (const item of items) {
      const cites = item.claimIds.length ? ` [${item.claimIds.join(", ")}]` : "";
      drawWrapped(`* ${item.text}${cites}`, margin, contentWidth, 4.9, { fontSize: 9.8 });
      y += 1.2;
    }
  };

  drawBulletSection("Key Opportunities", fr?.keyOpportunities);
  drawBulletSection("Key Risks", fr?.keyRisks);
  drawBulletSection("Suggested Next Steps", fr?.suggestedNextSteps);

  // Evidence Sections
  const sectionOrder: Array<keyof ReportSkeleton["sections"]> = [
    "demand",
    "competitors",
    "requirements",
    "buyers",
  ];

  for (const key of sectionOrder) {
    drawSectionHeading(SECTION_LABELS[key]);
    const kept = report.sections[key].filter(
      (c) => c.status === "verified" || c.status === "verified_partial"
    );

    if (kept.length === 0) {
      drawWrapped(
        "No verified claims found in public sources for this section.",
        margin,
        contentWidth,
        4.8,
        { fontSize: 9.5, italic: true, color: [110, 114, 128] }
      );
      continue;
    }

    for (const claim of kept) {
      ensureSpace(22);
      const statusLabel =
        claim.status === "verified" ? "Verified" : "Partially Supported";
      const authorityLabel =
        claim.sourceType === "official"
          ? "Official Authority"
          : claim.sourceType === "industry"
            ? "Industry Source"
            : claim.sourceType === "news"
              ? "News Report"
              : "Web Source";

      drawWrapped(
        `[${claim.id}] ${statusLabel} (${authorityLabel}, ${Math.round(claim.confidence * 100)}% confidence)`,
        margin,
        contentWidth,
        4.4,
        { fontSize: 8.5, bold: true, color: [21, 128, 61] }
      );
      drawWrapped(claim.text, margin, contentWidth, 4.8, { fontSize: 9.8, bold: false });

      const passage = claim.supportingPassage || claim.sourceQuote;
      if (passage) {
        drawWrapped(`Quote: "${passage}"`, margin + 3, contentWidth - 3, 4.3, {
          fontSize: 8.8,
          italic: true,
          color: [75, 80, 95],
        });
      }
      drawWrapped(
        `Source: ${claim.sourceTitle} - ${claim.sourceUrl}`,
        margin + 3,
        contentWidth - 3,
        4.2,
        { fontSize: 8.3, color: [95, 100, 115] }
      );
      y += 3;
    }
  }

  // What could not be verified
  if (fr && fr.whatWeCouldNotFind.length > 0) {
    drawSectionHeading("Unanswered Questions (Research Gaps)");
    for (const gap of fr.whatWeCouldNotFind) {
      drawWrapped(`* ${gap}`, margin, contentWidth, 4.6, {
        fontSize: 9.2,
        color: [75, 80, 95],
      });
      y += 1;
    }
  }

  // Page numbers footer
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.2);
    doc.setTextColor(130, 134, 148);
    doc.text(
      `MarketLens Export Brief  |  Page ${p} of ${totalPages}`,
      margin,
      pageHeight - 9
    );
  }

  const slug = slugifyFilename(`${report.input.product}-${report.input.targetMarket}`);
  doc.save(`marketlens-brief-${slug}.pdf`);
}

