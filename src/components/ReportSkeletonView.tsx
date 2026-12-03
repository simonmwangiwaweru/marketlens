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
      <div className="ml-surface rounded-xl p-8">
        <h3 className="text-base font-semibold text-slate-900">
          Report Skeleton Pending
        </h3>
        <p className="text-sm text-slate-600 mt-1.5 max-w-2xl">
          Run the analysis for{" "}
          <span className="font-medium text-slate-900">{input.product}</span> to
          initialize the Report skeleton and verify all four research sections.
        </p>
      </div>
    );
  }

  const summary = report.verificationSummary;

  return (
    <div className="space-y-5">
      <ScrollReveal>
        <section className="ml-surface rounded-xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>{report.reportId}</span>
                <span aria-hidden="true">·</span>
                <span className="capitalize font-medium text-[#C9351F]">
                  Status: {report.status.replace("_", " ")}
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {new Date(report.createdAt).toLocaleString()}
                </span>
              </div>
              <h3 className="text-lg font-semibold text-slate-900 mt-2">
                Export Market Report — {report.input.product}
              </h3>
            </div>
          </div>

          <div className="mt-4">
            <h4 className="text-xs font-semibold text-slate-500">
              Executive Summary
            </h4>
            <p className="text-sm text-slate-700 mt-1.5 leading-relaxed">
              {report.executiveSummary ??
                (summary
                  ? `Verification complete (${summary.verified} verified, ${summary.verifiedPartial} partial, ${summary.rejected} rejected, ${summary.unchecked} unchecked).`
                  : "Not yet synthesized.")}
            </p>
          </div>
        </section>
      </ScrollReveal>

      <ScrollReveal>
        <div className="ml-surface rounded-xl divide-y divide-slate-200">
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
                  <h4 className="text-sm font-semibold text-slate-900">
                    <span className="text-[#E5432A] tabular-nums mr-2">
                      0{idx + 1}.
                    </span>
                    {SECTION_LABELS[section]}
                  </h4>
                  <div className="text-xs text-slate-500 tabular-nums">
                    {secCounts
                      ? `${secCounts.verified} verified · ${secCounts.verifiedPartial} partial · ${secCounts.rejected} rejected · ${secCounts.unchecked} unchecked`
                      : `${keptClaims.length} claims`}{" "}
                    · {gaps.length} gaps · {plannedTask?.questions.length ?? 0}{" "}
                    questions
                  </div>
                </div>

                {keptClaims.length === 0 ? (
                  <p className="text-xs text-slate-500 mt-3">
                    No verified or partially supported claims in this section.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2.5">
                    {keptClaims.map((claim) => (
                      <motion.li
                        key={claim.id}
                        whileHover={prefersReduced ? undefined : { y: -1 }}
                        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                        className="rounded-lg border border-slate-200 bg-slate-50/50 p-3.5 text-sm text-slate-800 hover:bg-white hover:border-slate-300 transition-colors"
                      >
                        <p>{sanitizeDisplayText(claim.text)}</p>
                        <div className="mt-2 text-xs text-slate-500 flex flex-wrap items-center gap-2">
                          <a
                            href={safeHttpUrl(claim.sourceUrl)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#C9351F] hover:underline font-medium"
                          >
                            <span>{sanitizeDisplayText(claim.sourceTitle)}</span>
                            <ExternalLink
                              className="w-3 h-3"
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
