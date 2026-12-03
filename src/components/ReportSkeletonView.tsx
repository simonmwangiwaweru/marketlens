import { ExternalLink } from "lucide-react";
import { motion } from "motion/react";
import type {
  ClaimSection,
  MarketAnalysisInput,
  ReportSkeleton,
  ResearchCategory,
} from "../types/marketlens";
import {
  safeHttpUrl,
  sanitizeDisplayText,
  SECTION_LABELS,
} from "../types/marketlens";
import { ScrollReveal, usePrefersReducedMotion } from "./MotionPrimitives";

interface ReportSkeletonViewProps {
  report: ReportSkeleton | null;
  input: MarketAnalysisInput;
}

const SECTION_MAPPING: {
  section: ClaimSection;
  taskCategory: ResearchCategory;
}[] = [
  { section: "demand", taskCategory: "demand" },
  { section: "competitors", taskCategory: "competitors" },
  { section: "requirements", taskCategory: "import_requirements" },
  { section: "buyers", taskCategory: "buyer_segments" },
];

export function ReportSkeletonView({ report, input }: ReportSkeletonViewProps) {
  const prefersReduced = usePrefersReducedMotion();

  if (!report) {
    return (
      <div className="ml-surface p-8">
        <h3 className="text-base font-extrabold text-[var(--text)]">
          Report Skeleton Pending
        </h3>
        <p className="text-sm text-[var(--text-muted)] mt-1.5 max-w-2xl">
          Run the analysis for{" "}
          <span className="font-semibold text-[var(--text)]">
            {input.product}
          </span>{" "}
          to initialize the Report skeleton and verify all four research
          sections.
        </p>
      </div>
    );
  }

  const summary = report.verificationSummary;

  return (
    <div className="space-y-5">
      <ScrollReveal>
        <section className="ml-surface p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[var(--line)]">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                <span>{report.reportId}</span>
                <span aria-hidden="true">·</span>
                <span className="capitalize font-semibold text-[var(--vermilion-deep)]">
                  Status: {report.status.replace("_", " ")}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {new Date(report.createdAt).toLocaleString()}
                </span>
              </div>
              <h3 className="text-lg font-extrabold text-[var(--text)] mt-2">
                Export Market Report — {report.input.product}
              </h3>
            </div>
          </div>

          <div className="mt-4">
            <h4 className="text-xs font-bold text-[var(--text-muted)]">
              Executive Summary
            </h4>
            <p className="text-sm text-[var(--text)] mt-1.5 leading-relaxed">
              {report.executiveSummary ??
                (summary
                  ? `Verification complete (${summary.verified} verified, ${summary.verifiedPartial} partial, ${summary.rejected} rejected, ${summary.unchecked} unchecked).`
                  : "Not yet synthesized.")}
            </p>
          </div>
        </section>
      </ScrollReveal>

      <ScrollReveal>
        <div className="ml-surface divide-y divide-[var(--line)]">
          {SECTION_MAPPING.map(({ section, taskCategory }, idx) => {
            const allClaims = report.sections[section];
            const keptClaims = allClaims.filter(
              (c) => c.status === "verified" || c.status === "verified_partial"
            );
            const gaps = report.gaps?.[section] ?? [];
            const plannedTask = report.researchPlan?.tasks.find(
              (t) => t.category === taskCategory
            );
            const secCounts = summary?.bySection[section];

            return (
              <section key={section} className="p-6">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h4 className="text-sm font-extrabold text-[var(--text)]">
                    <span className="text-[var(--vermilion)] tabular-nums mr-2">
                      0{idx + 1}.
                    </span>
                    {SECTION_LABELS[section]}
                  </h4>
                  <div className="text-xs text-[var(--text-muted)] tabular-nums">
                    {secCounts
                      ? `${secCounts.verified} verified · ${secCounts.verifiedPartial} partial · ${secCounts.rejected} rejected · ${secCounts.unchecked} unchecked`
                      : `${keptClaims.length} claims`}{" "}
                    · {gaps.length} gaps · {plannedTask?.questions.length ?? 0}{" "}
                    questions
                  </div>
                </div>

                {keptClaims.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] mt-3">
                    No verified or partially supported claims in this section.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2.5">
                    {keptClaims.map((claim) => (
                      <motion.li
                        key={claim.id}
                        whileHover={prefersReduced ? undefined : { y: -1 }}
                        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                        className="rounded-[var(--radius-s)] border border-[var(--line)] bg-[var(--surface)] p-3.5 text-sm text-[var(--text)] hover:border-[var(--line-strong)] transition-colors"
                      >
                        <p>{sanitizeDisplayText(claim.text)}</p>
                        <div className="mt-2 text-xs text-[var(--text-muted)] flex flex-wrap items-center gap-2">
                          <a
                            href={safeHttpUrl(claim.sourceUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[var(--vermilion-deep)] hover:underline font-semibold"
                          >
                            <span>{sanitizeDisplayText(claim.sourceTitle)}</span>
                            <ExternalLink
                              className="w-3.5 h-3.5"
                              aria-hidden="true"
                            />
                          </a>
                          <span aria-hidden="true">·</span>
                          <span>{claim.sourceType}</span>
                          <span aria-hidden="true">·</span>
                          <span>{claim.status}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {Math.round(claim.confidence * 100)}%
                          </span>
                        </div>
                      </motion.li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      </ScrollReveal>
    </div>
  );
}
