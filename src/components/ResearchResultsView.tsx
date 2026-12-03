import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  FileSearch,
  FileText,
  HelpCircle,
  Loader2,
  Newspaper,
  Printer,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import {
  buildReportMarkdown,
  downloadTextFile,
  slugifyFilename,
} from "../lib/exportReport";
import type {
  AgentError,
  AgentTrace,
  Claim,
  MarketAnalysisInput,
  ReportCitedSentence,
  ReportSkeleton,
  ResearchGap,
  ResearchPlan,
  SourceType,
  VerificationSummary,
} from "../types/marketlens";
import {
  safeHttpUrl,
  sanitizeDisplayText,
  SECTION_LABELS,
} from "../types/marketlens";
import type { InspectorTab } from "./InspectorDrawer";
import { ScrollReveal, usePrefersReducedMotion } from "./MotionPrimitives";
import { PreRunSpecimen } from "./PreRunSpecimen";

interface ResearchResultsViewProps {
  report: ReportSkeleton | null;
  plan: ResearchPlan | null;
  traces: AgentTrace[];
  input: MarketAnalysisInput;
  isRunning: boolean;
  error: AgentError | string | null;
  rateLimitCountdown: number | null;
  autoRetriedOnce: boolean;
  onCancelCountdown: () => void;
  onRunAnalysis: () => void;
  onOpenInspector: (tab?: InspectorTab) => void;
}

function SourceAuthorityBadge({ sourceType }: { sourceType: SourceType }) {
  switch (sourceType) {
    case "official":
      return (
        <span
          className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap shrink-0"
          style={{
            color: "var(--success)",
            backgroundColor: "var(--success-bg)",
            border: "1px solid var(--success-border)",
          }}
        >
          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Official Government / Customs</span>
        </span>
      );
    case "industry":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--surface)] px-2.5 py-0.5 text-xs font-medium text-[var(--text)] whitespace-nowrap shrink-0">
          <Building2
            className="w-3.5 h-3.5 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <span>Industry Source</span>
        </span>
      );
    case "news":
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--surface)] px-2.5 py-0.5 text-xs font-medium text-[var(--text)] whitespace-nowrap shrink-0">
          <Newspaper
            className="w-3.5 h-3.5 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <span>News Media</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--surface)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-muted)] whitespace-nowrap shrink-0">
          <FileText className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Third-Party Source</span>
        </span>
      );
  }
}

function VerificationStatusText({ status }: { status: Claim["status"] }) {
  const prefersReduced = usePrefersReducedMotion();
  const [rolledIn, setRolledIn] = useState(prefersReduced);

  useEffect(() => {
    if (status !== "verified") return;
    if (prefersReduced) {
      setRolledIn(true);
      return;
    }
    setRolledIn(false);
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setRolledIn(true);
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  }, [status, prefersReduced]);

  if (status === "verified") {
    return (
      <span
        className="inline-flex items-center gap-1.5 text-xs font-bold whitespace-nowrap shrink-0"
        style={{ color: "var(--success)" }}
      >
        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="sr-only">Verified</span>
        <span
          aria-hidden="true"
          className="relative h-4 overflow-hidden inline-flex items-center"
        >
          <span className="opacity-0 select-none pointer-events-none">
            Checking
          </span>
          <span
            className={`absolute inset-0 flex items-center transition-all duration-220 ease-out ${
              rolledIn
                ? "-translate-y-full opacity-0"
                : "translate-y-0 opacity-100 text-[var(--text-muted)]"
            }`}
          >
            Checking
          </span>
          <span
            className={`absolute inset-0 flex items-center transition-all duration-220 ease-out ${
              rolledIn
                ? "translate-y-0 opacity-100"
                : "translate-y-full opacity-0"
            }`}
          >
            Verified
          </span>
        </span>
      </span>
    );
  }

  if (status === "verified_partial") {
    return (
      <span
        className="inline-flex items-center gap-1.5 text-xs font-bold whitespace-nowrap shrink-0"
        style={{ color: "var(--warning)" }}
      >
        <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>Partially supported</span>
      </span>
    );
  }

  if (status === "rejected") {
    return (
      <span
        className="inline-flex items-center gap-1.5 text-xs font-bold whitespace-nowrap shrink-0"
        style={{ color: "var(--danger)" }}
      >
        <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>Removed</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)] whitespace-nowrap shrink-0">
      <HelpCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>Could not check</span>
    </span>
  );
}

function LiveStagesCard({
  input,
  plan,
  traces,
  onOpenInspector,
}: {
  input: MarketAnalysisInput;
  plan: ResearchPlan | null;
  traces: AgentTrace[];
  onOpenInspector: (tab?: InspectorTab) => void;
}) {
  const plannerTrace = traces.find((t) => t.agentName === "PlannerAgent");
  const researchTraces = traces.filter((t) =>
    ["DemandAgent", "CompetitorAgent", "RequirementsAgent", "BuyerAgent"].includes(
      t.agentName
    )
  );
  const verifierTrace = traces.find((t) => t.agentName === "VerifierAgent");
  const writerTrace = traces.find((t) => t.agentName === "ReportWriterAgent");

  const completedResearchCount = researchTraces.filter(
    (t) => t.status === "completed" || t.status === "failed"
  ).length;

  let verifiedProgressLabel = "Waiting for research findings";
  if (verifierTrace?.outputSummary) {
    verifiedProgressLabel = verifierTrace.outputSummary;
  } else if (verifierTrace?.status === "running") {
    verifiedProgressLabel = "Fetching source URLs and auditing quotes...";
  }

  const stage1Done = Boolean(plan || plannerTrace?.status === "completed");
  const stage2Done =
    researchTraces.length >= 4 && completedResearchCount >= 4;
  const stage2Active =
    stage1Done && !stage2Done && researchTraces.length > 0;
  const stage3Done = verifierTrace?.status === "completed";
  const stage3Active =
    verifierTrace?.status === "running" ||
    verifierTrace?.status === "retrying";
  const stage4Done = writerTrace?.status === "completed";
  const stage4Active =
    writerTrace?.status === "running" || writerTrace?.status === "retrying";

  const stages = [
    {
      num: "01",
      title: "Planning research questions",
      detail: stage1Done
        ? "4 export pillars scoped"
        : plannerTrace?.status === "retrying"
          ? "Retrying scope generation..."
          : "Defining demand, competitor, rule, and buyer queries...",
      done: stage1Done,
      active: !stage1Done,
    },
    {
      num: "02",
      title: "Searching 4 market areas",
      detail: stage2Done
        ? "4 of 4 areas gathered"
        : stage2Active
          ? `${completedResearchCount}/4 areas completed`
          : "Waiting for plan",
      done: stage2Done,
      active: stage2Active,
    },
    {
      num: "03",
      title: "Verifying claims against source pages",
      detail: verifiedProgressLabel,
      done: stage3Done,
      active: stage3Active,
    },
    {
      num: "04",
      title: "Assembling cited report",
      detail: stage4Done
        ? "Executive summary & next steps complete"
        : stage4Active
          ? "Writing strictly cited brief..."
          : "Waiting for verified claims",
      done: stage4Done,
      active: stage4Active,
    },
  ];

  return (
    <section
      className="no-print ml-surface p-6 sm:p-8 space-y-6"
      aria-live="polite"
      aria-label="Live market verification progress"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[var(--line)]">
        <div>
          <span className="text-xs font-semibold text-[var(--vermilion-deep)]">
            Live Verification Run
          </span>
          <h2 className="text-xl sm:text-2xl font-extrabold text-[var(--text)] mt-1">
            Checking sources for {input.product}
          </h2>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            {input.originCountry} → {input.targetMarket} ·{" "}
            <span className="capitalize">{input.businessSize}</span> business
          </p>
        </div>

        <button
          type="button"
          onClick={() => onOpenInspector("trace")}
          className="ml-btn-secondary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold cursor-pointer shrink-0"
        >
          <FileSearch className="w-4 h-4" aria-hidden="true" />
          <span>Inspect live pipeline trace</span>
        </button>
      </div>

      <ol className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {stages.map((st) => (
          <li
            key={st.num}
            className="rounded-[var(--radius-s)] border p-4 transition-colors"
            style={{
              borderColor: st.active
                ? "var(--vermilion)"
                : st.done
                  ? "var(--success-border)"
                  : "var(--line)",
              backgroundColor: st.done
                ? "var(--success-bg)"
                : "var(--surface)",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold tabular-nums text-[var(--text-muted)]">
                Stage {st.num}
              </span>
              {st.done ? (
                <CheckCircle2
                  className="w-4 h-4 shrink-0"
                  style={{ color: "var(--success)" }}
                  aria-hidden="true"
                />
              ) : st.active ? (
                <Loader2
                  className="w-4 h-4 shrink-0 animate-spin text-[var(--vermilion)]"
                  aria-hidden="true"
                />
              ) : (
                <Clock
                  className="w-4 h-4 shrink-0 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
              )}
            </div>
            <h3 className="text-sm font-bold text-[var(--text)] mt-2">
              {st.title}
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-1 tabular-nums">
              {st.detail}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function VerificationSummaryBanner({
  summary,
  reportId,
}: {
  summary: VerificationSummary;
  reportId: string;
}) {
  const prefersReduced = usePrefersReducedMotion();
  const total = summary.totalClaims;
  const targetPct = total > 0 ? Math.round((summary.verified / total) * 100) : 0;

  const [animatedPct, setAnimatedPct] = useState(prefersReduced ? targetPct : 0);
  const [counts, setCounts] = useState({
    verified: prefersReduced ? summary.verified : 0,
    verifiedPartial: prefersReduced ? summary.verifiedPartial : 0,
    rejected: prefersReduced ? summary.rejected : 0,
    unchecked: prefersReduced ? summary.unchecked : 0,
  });
  const animatedReportRef = useRef<string | null>(null);

  useEffect(() => {
    if (prefersReduced || animatedReportRef.current === reportId) {
      setAnimatedPct(targetPct);
      setCounts({
        verified: summary.verified,
        verifiedPartial: summary.verifiedPartial,
        rejected: summary.rejected,
        unchecked: summary.unchecked,
      });
      animatedReportRef.current = reportId;
      return;
    }

    animatedReportRef.current = reportId;
    const durationMs = 950;
    const startMs = performance.now();
    let rafId = 0;

    const step = (now: number) => {
      const progress = Math.min(1, (now - startMs) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);

      setAnimatedPct(Math.round(targetPct * eased));
      setCounts({
        verified: Math.round(summary.verified * eased),
        verifiedPartial: Math.round(summary.verifiedPartial * eased),
        rejected: Math.round(summary.rejected * eased),
        unchecked: Math.round(summary.unchecked * eased),
      });

      if (progress < 1) {
        rafId = window.requestAnimationFrame(step);
      } else {
        setAnimatedPct(targetPct);
        setCounts({
          verified: summary.verified,
          verifiedPartial: summary.verifiedPartial,
          rejected: summary.rejected,
          unchecked: summary.unchecked,
        });
      }
    };

    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    reportId,
    targetPct,
    summary.verified,
    summary.verifiedPartial,
    summary.rejected,
    summary.unchecked,
    prefersReduced,
  ]);

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (animatedPct / 100) * circumference;

  return (
    <ScrollReveal>
      <section
        className="ml-surface p-6 sm:p-8"
        aria-labelledby="verification-summary-heading"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-3 pb-4 border-b border-[var(--line)]">
          <div>
            <h3
              id="verification-summary-heading"
              className="text-lg font-extrabold text-[var(--text)]"
            >
              Verification Summary
            </h3>
            <p className="text-sm text-[var(--text-muted)] mt-0.5">
              Source-page quote and numeric verification across all researched
              claims
            </p>
          </div>
          <p className="text-sm font-semibold text-[var(--text-muted)] tabular-nums">
            {summary.totalClaims} claims audited
          </p>
        </div>

        <div className="mt-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          <div className="md:col-span-4 flex flex-col items-center justify-center py-2">
            <div className="relative w-36 h-36 flex items-center justify-center">
              <svg
                viewBox="0 0 140 140"
                className="w-36 h-36 -rotate-90"
                aria-hidden="true"
              >
                <circle
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke="var(--line)"
                  strokeWidth="10"
                />
                <circle
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke="var(--vermilion)"
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                />
              </svg>

              <div className="absolute flex flex-col items-center justify-center">
                <span className="sr-only">{targetPct}% verified</span>
                <span
                  aria-hidden="true"
                  className="text-3xl font-extrabold text-[var(--text)] tabular-nums leading-none"
                >
                  {animatedPct}%
                </span>
                <span className="text-xs text-[var(--text-muted)] mt-1 font-semibold">
                  Verified
                </span>
              </div>
            </div>
          </div>

          <div className="md:col-span-8 grid grid-cols-2 gap-3.5">
            <motion.div
              whileHover={prefersReduced ? undefined : { y: -2 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-[var(--radius-s)] p-4 transition-colors"
              style={{
                backgroundColor: "var(--success-bg)",
                border: "1px solid var(--success-border)",
              }}
            >
              <div
                className="flex items-center justify-between gap-2 text-xs font-bold"
                style={{ color: "var(--success)" }}
              >
                <span>Verified</span>
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="mt-2 text-2xl sm:text-3xl font-extrabold text-[var(--text)] tabular-nums">
                <span className="sr-only">{summary.verified}</span>
                <span aria-hidden="true">{counts.verified}</span>
              </div>
            </motion.div>

            <motion.div
              whileHover={prefersReduced ? undefined : { y: -2 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-[var(--radius-s)] p-4 transition-colors"
              style={{
                backgroundColor: "var(--warning-bg)",
                border: "1px solid var(--warning-border)",
              }}
            >
              <div
                className="flex items-center justify-between gap-2 text-xs font-bold"
                style={{ color: "var(--warning)" }}
              >
                <span>Partially supported</span>
                <AlertTriangle className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="mt-2 text-2xl sm:text-3xl font-extrabold text-[var(--text)] tabular-nums">
                <span className="sr-only">{summary.verifiedPartial}</span>
                <span aria-hidden="true">{counts.verifiedPartial}</span>
              </div>
            </motion.div>

            <motion.div
              whileHover={prefersReduced ? undefined : { y: -2 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-[var(--radius-s)] p-4 transition-colors"
              style={{
                backgroundColor: "var(--danger-bg)",
                border: "1px solid var(--danger-border)",
              }}
            >
              <div
                className="flex items-center justify-between gap-2 text-xs font-bold"
                style={{ color: "var(--danger)" }}
              >
                <span>Removed</span>
                <XCircle className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="mt-2 text-2xl sm:text-3xl font-extrabold text-[var(--text)] tabular-nums">
                <span className="sr-only">{summary.rejected}</span>
                <span aria-hidden="true">{counts.rejected}</span>
              </div>
            </motion.div>

            <motion.div
              whileHover={prefersReduced ? undefined : { y: -2 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-[var(--radius-s)] border border-[var(--line)] bg-[var(--surface)] p-4 transition-colors"
            >
              <div className="flex items-center justify-between gap-2 text-xs font-bold text-[var(--text-muted)]">
                <span>Could not be checked</span>
                <HelpCircle className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="mt-2 text-2xl sm:text-3xl font-extrabold text-[var(--text)] tabular-nums">
                <span className="sr-only">{summary.unchecked}</span>
                <span aria-hidden="true">{counts.unchecked}</span>
              </div>
            </motion.div>
          </div>
        </div>
      </section>
    </ScrollReveal>
  );
}

function CitedSentenceList({
  items,
  onSelectClaim,
  isSuggestions = false,
}: {
  items: ReportCitedSentence[];
  onSelectClaim: (claimId: string) => void;
  isSuggestions?: boolean;
}) {
  const prefersReduced = usePrefersReducedMotion();

  return (
    <ul className="divide-y divide-[var(--line)]">
      {items.map((item, idx) => (
        <motion.li
          key={`${idx}-${item.claimIds.join("-")}`}
          initial={prefersReduced ? false : { opacity: 0, y: 10 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.15 }}
          transition={{
            duration: 0.3,
            delay: Math.min(idx * 0.04, 0.24),
            ease: [0.16, 1, 0.3, 1],
          }}
          className="py-4 first:pt-1 last:pb-1 text-base text-[var(--text)] leading-relaxed"
        >
          <p>
            {isSuggestions && !/^suggested\b/i.test(item.text) && (
              <span className="font-bold text-[var(--vermilion-deep)] mr-1.5">
                Suggestion:
              </span>
            )}
            {sanitizeDisplayText(item.text)}
          </p>
          {item.claimIds.length > 0 && (
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              {item.claimIds.map((claimId) => (
                <motion.button
                  key={claimId}
                  type="button"
                  whileHover={prefersReduced ? undefined : { y: -1 }}
                  whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                  onClick={() => onSelectClaim(claimId)}
                  className="inline-flex items-center rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] px-2.5 py-1 text-xs font-bold text-[var(--vermilion-deep)] hover:border-[var(--vermilion)] transition-colors cursor-pointer tabular-nums"
                  title={`Jump to ${claimId}`}
                >
                  {claimId}
                </motion.button>
              ))}
            </div>
          )}
        </motion.li>
      ))}
    </ul>
  );
}

interface SectionBlockProps {
  id: string;
  indexLabel: string;
  title: string;
  subtitle: string;
  claims: Claim[];
  gaps: ResearchGap[];
  agentTrace?: AgentTrace;
  agentError?: AgentError;
  isRunning: boolean;
  isVerifying: boolean;
  highlightedClaimId: string | null;
  showOfficialRequirementCallout?: boolean;
}

function ClaimCard({
  claim,
  isHighlighted,
}: {
  claim: Claim;
  isHighlighted: boolean;
}) {
  const prefersReduced = usePrefersReducedMotion();
  const [expanded, setExpanded] = useState(false);
  const passage = sanitizeDisplayText(
    claim.supportingPassage || claim.sourceQuote
  );
  const safeUrl = safeHttpUrl(claim.sourceUrl);
  const cleanTitle = sanitizeDisplayText(claim.sourceTitle);

  return (
    <motion.li
      id={`claim-card-${claim.id}`}
      layout={!prefersReduced}
      initial={prefersReduced ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={prefersReduced ? undefined : { opacity: 0, scale: 0.98 }}
      whileHover={prefersReduced ? undefined : { y: -2 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className={`rounded-[var(--radius-s)] border p-5 transition-colors ${
        isHighlighted
          ? "border-[var(--vermilion)] ring-2 ring-[var(--vermilion)]/30 bg-[var(--surface)]"
          : "border-[var(--line)] bg-[var(--surface-elevated)] hover:border-[var(--line-strong)]"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex-1 min-w-[240px] space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-[var(--text-muted)] tabular-nums">
              {claim.id}
            </span>
            <span aria-hidden="true" className="text-[var(--text-muted)]">
              ·
            </span>
            <SourceAuthorityBadge sourceType={claim.sourceType} />
          </div>
          <p className="text-sm sm:text-base text-[var(--text)] leading-relaxed pt-1">
            {sanitizeDisplayText(claim.text)}
          </p>
        </div>

        <div className="shrink-0">
          <VerificationStatusText status={claim.status} />
        </div>
      </div>

      {claim.status === "verified_partial" && claim.verifierReason && (
        <div
          className="mt-3.5 rounded-[var(--radius-s)] px-3.5 py-2.5 text-xs sm:text-sm"
          style={{
            color: "var(--warning)",
            backgroundColor: "var(--warning-bg)",
            border: "1px solid var(--warning-border)",
          }}
        >
          <span className="font-bold">Verification note: </span>
          {sanitizeDisplayText(claim.verifierReason)}
        </div>
      )}

      {claim.section === "requirements" && claim.needsOfficialConfirmation && (
        <div
          className="mt-3.5 rounded-[var(--radius-s)] px-3.5 py-2.5 text-xs sm:text-sm font-medium flex items-center gap-2"
          style={{
            color: "var(--warning)",
            backgroundColor: "var(--warning-bg)",
            border: "1px solid var(--warning-border)",
          }}
        >
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>
            Confirm with the official authority — sourced from {claim.sourceType}{" "}
            documentation rather than an official government or customs portal.
          </span>
        </div>
      )}

      <div className="mt-4 pt-3 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-[var(--text-muted)]">
        <div className="flex flex-wrap items-center gap-4 min-w-0">
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-semibold text-[var(--text)] hover:text-[var(--vermilion-deep)] hover:underline underline-offset-2 transition-colors min-w-0 max-w-full"
          >
            <span className="truncate max-w-[300px] print:max-w-none print:whitespace-normal">
              {cleanTitle}
            </span>
            <ExternalLink
              className="no-print w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]"
              aria-hidden="true"
            />
          </a>

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            className="no-print inline-flex items-center gap-1 text-[var(--vermilion-deep)] hover:underline font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            {expanded ? (
              <ChevronDown className="w-4 h-4" aria-hidden="true" />
            ) : (
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{expanded ? "Hide passage" : "Supporting passage"}</span>
          </button>
        </div>

        <span className="text-xs font-semibold tabular-nums text-[var(--text-muted)] whitespace-nowrap shrink-0">
          {Math.round(claim.confidence * 100)}% confidence
        </span>
      </div>

      {/* Visible source URL strictly for print / PDF */}
      <p className="hidden print:block mt-2 text-xs text-black break-all">
        Source URL: {safeUrl}
      </p>

      {/* Always expanded in print/PDF, animated toggle on screen */}
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={prefersReduced ? undefined : { opacity: 0, height: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="no-print overflow-hidden"
          >
            <div className="mt-3.5 rounded-[var(--radius-s)] bg-[var(--surface)] border border-[var(--line)] px-4 py-3 text-sm text-[var(--text)] space-y-1.5">
              <blockquote className="leading-relaxed italic">
                &ldquo;{passage}&rdquo;
              </blockquote>
              {claim.verifierReason && claim.status === "verified" && (
                <p className="text-xs text-[var(--text-muted)] not-italic">
                  Source check: {sanitizeDisplayText(claim.verifierReason)}
                </p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="hidden print:block mt-3 rounded-lg border border-slate-300 px-3.5 py-2.5 text-xs text-black space-y-1.5">
        <blockquote className="leading-relaxed italic">
          &ldquo;{passage}&rdquo;
        </blockquote>
        {claim.verifierReason && claim.status === "verified" && (
          <p className="text-black not-italic text-xs">
            Source check: {sanitizeDisplayText(claim.verifierReason)}
          </p>
        )}
      </div>
    </motion.li>
  );
}

function SectionBlock({
  id,
  indexLabel,
  title,
  subtitle,
  claims,
  gaps,
  agentTrace,
  agentError,
  isRunning,
  isVerifying,
  highlightedClaimId,
  showOfficialRequirementCallout = false,
}: SectionBlockProps) {
  const prefersReduced = usePrefersReducedMotion();
  const [statusFilter, setStatusFilter] = useState<
    "all" | "verified" | "verified_partial"
  >("all");

  const keptClaims = claims.filter(
    (c) => c.status === "verified" || c.status === "verified_partial"
  );
  const verifiedOnlyCount = keptClaims.filter(
    (c) => c.status === "verified"
  ).length;
  const partialOnlyCount = keptClaims.filter(
    (c) => c.status === "verified_partial"
  ).length;

  const filteredClaims =
    statusFilter === "all"
      ? keptClaims
      : keptClaims.filter((c) => c.status === statusFilter);

  const isAgentActive =
    isRunning &&
    (!agentTrace ||
      agentTrace.status === "running" ||
      agentTrace.status === "retrying" ||
      agentTrace.status === "queued" ||
      isVerifying);

  const showFilterControls = verifiedOnlyCount > 0 && partialOnlyCount > 0;

  return (
    <ScrollReveal>
      <section id={id} className="ml-surface p-6 sm:p-8 scroll-mt-36">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[var(--line)]">
          <div>
            <h3 className="text-lg font-extrabold text-[var(--text)] tracking-tight">
              <span className="text-[var(--vermilion)] tabular-nums mr-2">
                {indexLabel}
              </span>
              {title}
            </h3>
            <p className="text-sm text-[var(--text-muted)] mt-1">{subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {showFilterControls && (
              <div
                role="group"
                aria-label={`Filter ${title} claims`}
                className="no-print inline-flex items-center gap-1 p-1 rounded-[10px] bg-[var(--surface)] border border-[var(--line)]"
              >
                {(
                  [
                    { id: "all", label: `All (${keptClaims.length})` },
                    { id: "verified", label: `Verified (${verifiedOnlyCount})` },
                    {
                      id: "verified_partial",
                      label: `Partial (${partialOnlyCount})`,
                    },
                  ] as const
                ).map((opt) => {
                  const active = statusFilter === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setStatusFilter(opt.id)}
                      className={`px-3 py-1 text-xs font-semibold rounded-[7px] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        active
                          ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]"
                          : "text-[var(--text-muted)] hover:text-[var(--text)]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="text-xs font-semibold text-[var(--text-muted)] tabular-nums flex items-center gap-2 whitespace-nowrap">
              <span>{keptClaims.length} verified</span>
              <span aria-hidden="true">·</span>
              <span>{gaps.length} gaps</span>
            </div>
          </div>
        </div>

        {showOfficialRequirementCallout && (
          <div
            className="mt-4 rounded-[var(--radius-s)] px-4 py-3 flex items-center gap-2.5 text-sm font-semibold"
            style={{
              color: "var(--warning)",
              backgroundColor: "var(--warning-bg)",
              border: "1px solid var(--warning-border)",
            }}
          >
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              Import requirements should be confirmed with the official
              authority before shipping.
            </span>
          </div>
        )}

        {agentError && (
          <div
            className="mt-4 rounded-[var(--radius-s)] px-4 py-3 flex items-start gap-2.5"
            style={{
              color: "var(--danger)",
              backgroundColor: "var(--danger-bg)",
              border: "1px solid var(--danger-border)",
            }}
          >
            <AlertCircle
              className="w-4 h-4 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="text-sm min-w-0">
              <p className="font-bold">
                Research error in {title} ({agentError.code})
              </p>
              <p className="mt-0.5">{agentError.message}</p>
            </div>
          </div>
        )}

        {isAgentActive && keptClaims.length === 0 && !agentError && (
          <div className="mt-5 space-y-4" aria-busy="true">
            <div className="flex items-center gap-2 text-sm text-[var(--vermilion-deep)] font-semibold">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>
                {isVerifying
                  ? `Verifying ${title.toLowerCase()} claims against source pages...`
                  : `Searching web sources for ${title.toLowerCase()}...`}
              </span>
            </div>
            <div className="space-y-3 animate-pulse">
              <div className="h-4 w-11/12 bg-[var(--line)] rounded" />
              <div className="h-14 w-full bg-[var(--surface)] rounded-[var(--radius-s)]" />
            </div>
          </div>
        )}

        {!isAgentActive && !agentError && keptClaims.length === 0 && (
          <p className="mt-4 text-sm text-[var(--text-muted)]">
            No verified or partially supported claims remained after source-page
            verification.
          </p>
        )}

        {filteredClaims.length > 0 && (
          <motion.ul layout={!prefersReduced} className="space-y-3.5 mt-5">
            <AnimatePresence mode="popLayout">
              {filteredClaims.map((claim) => (
                <ClaimCard
                  key={claim.id}
                  claim={claim}
                  isHighlighted={highlightedClaimId === claim.id}
                />
              ))}
            </AnimatePresence>
          </motion.ul>
        )}

        <div className="mt-6 pt-4 border-t border-[var(--line)]">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--text)]">
            <HelpCircle
              className="w-4 h-4 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <span>Research Gaps ({gaps.length})</span>
          </div>

          {gaps.length === 0 ? (
            <p className="mt-1.5 text-xs text-[var(--text-muted)]">
              No unanswered questions recorded in this section.
            </p>
          ) : (
            <ul className="mt-2.5 space-y-2">
              {gaps.map((gap) => (
                <li
                  key={gap.id}
                  className="rounded-[var(--radius-s)] bg-[var(--surface)] border border-[var(--line)] px-4 py-3 text-xs sm:text-sm"
                >
                  <p className="font-semibold text-[var(--text)]">
                    {gap.question}
                  </p>
                  <p className="text-[var(--text-muted)] mt-0.5">
                    {gap.reason}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </ScrollReveal>
  );
}

function CleanToggleSwitch({
  id,
  checked,
  onToggle,
  label,
  count,
  subtitle,
}: {
  id: string;
  checked: boolean;
  onToggle: () => void;
  label: string;
  count: number;
  subtitle: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-base font-bold text-[var(--text)]">
          <label htmlFor={id} className="cursor-pointer">
            {label}
          </label>
          <span className="text-sm font-semibold text-[var(--text-muted)] tabular-nums">
            · {count}
          </span>
        </div>
        <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
          {subtitle}
        </p>
      </div>

      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={onToggle}
        className={`no-print relative inline-flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition-colors duration-200 cursor-pointer ${
          checked
            ? "bg-[var(--vermilion)]"
            : "bg-[var(--line-strong)] hover:opacity-90"
        }`}
      >
        <span className="sr-only">{label}</span>
        <span
          aria-hidden="true"
          className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ease-out ${
            checked ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
}

function RemovedClaimsSection({ claims }: { claims: Claim[] }) {
  const prefersReduced = usePrefersReducedMotion();
  const [open, setOpen] = useState(false);

  return (
    <ScrollReveal>
      <section className="ml-surface p-6 sm:p-7">
        <CleanToggleSwitch
          id="toggle-removed-claims"
          checked={open}
          onToggle={() => setOpen((prev) => !prev)}
          label="Show removed claims"
          count={claims.length}
          subtitle="Rejected claims that failed source-page quote or numeric verification"
        />

        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={prefersReduced ? undefined : { opacity: 0, height: 0 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="no-print overflow-hidden"
            >
              <div className="mt-4 pt-4 border-t border-[var(--line)]">
                {claims.length === 0 ? (
                  <p className="text-sm text-[var(--text-muted)]">
                    No claims were rejected during source verification.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {claims.map((claim) => {
                      const url = safeHttpUrl(claim.sourceUrl);
                      return (
                        <li
                          key={claim.id}
                          className="rounded-[var(--radius-s)] bg-[var(--surface)] border border-[var(--line)] p-4 text-xs sm:text-sm space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[var(--text-muted)] font-semibold">
                              {SECTION_LABELS[claim.section]} · {claim.id}
                            </span>
                            <div className="flex items-center gap-3">
                              <SourceAuthorityBadge
                                sourceType={claim.sourceType}
                              />
                              <VerificationStatusText status={claim.status} />
                            </div>
                          </div>
                          <p className="text-sm sm:text-base text-[var(--text)]">
                            {sanitizeDisplayText(claim.text)}
                          </p>
                          <p
                            className="font-semibold"
                            style={{ color: "var(--danger)" }}
                          >
                            Rejection reason:{" "}
                            {sanitizeDisplayText(
                              claim.rejectionReason ||
                                claim.verifierReason ||
                                "Did not pass source verification."
                            )}
                          </p>
                          <a
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-[var(--vermilion-deep)] font-semibold hover:underline break-all"
                          >
                            <span>{sanitizeDisplayText(claim.sourceTitle)}</span>
                            <ExternalLink
                              className="w-3.5 h-3.5"
                              aria-hidden="true"
                            />
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Always expanded in print/PDF */}
        <div className="hidden print:block mt-4 pt-4 border-t border-slate-300">
          {claims.length === 0 ? (
            <p className="text-xs text-black">
              No claims were rejected during source verification.
            </p>
          ) : (
            <ul className="space-y-3">
              {claims.map((claim) => {
                const url = safeHttpUrl(claim.sourceUrl);
                return (
                  <li
                    key={`print-${claim.id}`}
                    className="rounded-lg border border-slate-300 p-3 text-xs space-y-1.5"
                  >
                    <div className="font-medium text-black">
                      {SECTION_LABELS[claim.section]} · {claim.id} · Removed
                    </div>
                    <p className="text-sm text-black">
                      {sanitizeDisplayText(claim.text)}
                    </p>
                    <p className="text-black">
                      Rejection reason:{" "}
                      {sanitizeDisplayText(
                        claim.rejectionReason ||
                          claim.verifierReason ||
                          "Did not pass source verification."
                      )}
                    </p>
                    <p className="text-xs text-black break-all">URL: {url}</p>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </ScrollReveal>
  );
}

function UncheckedClaimsSection({ claims }: { claims: Claim[] }) {
  const prefersReduced = usePrefersReducedMotion();
  const [open, setOpen] = useState(false);

  return (
    <ScrollReveal>
      <section className="ml-surface p-6 sm:p-7">
        <CleanToggleSwitch
          id="toggle-unchecked-claims"
          checked={open}
          onToggle={() => setOpen((prev) => !prev)}
          label="Show could not be checked"
          count={claims.length}
          subtitle="Claims whose source pages were unavailable, blocked, or unreadable"
        />

        <AnimatePresence initial={false}>
          {open && (
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={prefersReduced ? undefined : { opacity: 0, height: 0 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="no-print overflow-hidden"
            >
              <div className="mt-4 pt-4 border-t border-[var(--line)]">
                {claims.length === 0 ? (
                  <p className="text-sm text-[var(--text-muted)]">
                    All discovered source pages were reachable and checked.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {claims.map((claim) => {
                      const url = safeHttpUrl(claim.sourceUrl);
                      return (
                        <li
                          key={claim.id}
                          className="rounded-[var(--radius-s)] bg-[var(--surface)] border border-[var(--line)] p-4 text-xs sm:text-sm space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[var(--text-muted)] font-semibold">
                              {SECTION_LABELS[claim.section]} · {claim.id}
                            </span>
                            <div className="flex items-center gap-3">
                              <SourceAuthorityBadge
                                sourceType={claim.sourceType}
                              />
                              <VerificationStatusText status={claim.status} />
                            </div>
                          </div>
                          <p className="text-sm sm:text-base text-[var(--text)]">
                            {sanitizeDisplayText(claim.text)}
                          </p>
                          <p className="text-[var(--text-muted)]">
                            Reason:{" "}
                            {sanitizeDisplayText(
                              claim.verifierReason ||
                                "Source page could not be verified."
                            )}
                          </p>
                          <a
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-[var(--vermilion-deep)] font-semibold hover:underline break-all"
                          >
                            <span>{sanitizeDisplayText(claim.sourceTitle)}</span>
                            <ExternalLink
                              className="w-3.5 h-3.5"
                              aria-hidden="true"
                            />
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Always expanded in print/PDF */}
        <div className="hidden print:block mt-4 pt-4 border-t border-slate-300">
          {claims.length === 0 ? (
            <p className="text-xs text-black">
              All discovered source pages were reachable and checked.
            </p>
          ) : (
            <ul className="space-y-3">
              {claims.map((claim) => {
                const url = safeHttpUrl(claim.sourceUrl);
                return (
                  <li
                    key={`print-${claim.id}`}
                    className="rounded-lg border border-slate-300 p-3 text-xs space-y-1.5"
                  >
                    <div className="font-medium text-black">
                      {SECTION_LABELS[claim.section]} · {claim.id} · Unchecked
                    </div>
                    <p className="text-sm text-black">
                      {sanitizeDisplayText(claim.text)}
                    </p>
                    <p className="text-black">
                      Reason:{" "}
                      {sanitizeDisplayText(
                        claim.verifierReason ||
                          "Source page could not be verified."
                      )}
                    </p>
                    <p className="text-xs text-black break-all">URL: {url}</p>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>
    </ScrollReveal>
  );
}

export function ResearchResultsView({
  report,
  plan,
  traces,
  input,
  isRunning,
  error,
  rateLimitCountdown,
  autoRetriedOnce,
  onCancelCountdown,
  onRunAnalysis,
  onOpenInspector,
}: ResearchResultsViewProps) {
  const prefersReduced = usePrefersReducedMotion();
  const [highlightedClaimId, setHighlightedClaimId] = useState<string | null>(
    null
  );

  const handleSelectClaim = (claimId: string) => {
    setHighlightedClaimId(claimId);
    const el = document.getElementById(`claim-card-${claimId}`);
    if (el) {
      el.scrollIntoView({
        behavior: prefersReduced ? "auto" : "smooth",
        block: "center",
      });
    }
    window.setTimeout(() => {
      setHighlightedClaimId((curr) => (curr === claimId ? null : curr));
    }, 2600);
  };

  const scrollToAnchor = (anchorId: string) => {
    const el = document.getElementById(anchorId);
    if (el) {
      el.scrollIntoView({
        behavior: prefersReduced ? "auto" : "smooth",
        block: "start",
      });
    }
  };

  const demandTrace = traces.find((t) => t.agentName === "DemandAgent");
  const competitorTrace = traces.find((t) => t.agentName === "CompetitorAgent");
  const requirementsTrace = traces.find(
    (t) => t.agentName === "RequirementsAgent"
  );
  const buyerTrace = traces.find((t) => t.agentName === "BuyerAgent");
  const verifierTrace = traces.find((t) => t.agentName === "VerifierAgent");

  const isVerifying =
    isRunning && Boolean(verifierTrace && verifierTrace.status === "running");

  const anyFallbackUsed = traces.some(
    (t) =>
      t.fallbackUsed || Boolean(t.outputSummary?.includes("Fallback model"))
  );

  const demandError = report?.agentErrors.find(
    (e) => e.agentName === "DemandAgent"
  );
  const competitorError = report?.agentErrors.find(
    (e) => e.agentName === "CompetitorAgent"
  );
  const requirementsError = report?.agentErrors.find(
    (e) => e.agentName === "RequirementsAgent"
  );
  const buyerError = report?.agentErrors.find(
    (e) => e.agentName === "BuyerAgent"
  );

  if (!isRunning && !plan && !report && error) {
    const errorMessage = typeof error === "string" ? error : error.message;
    const errorCode = typeof error === "string" ? null : error.code;
    const isRateLimited =
      errorCode === "RATE_LIMITED" ||
      errorMessage.toLowerCase().includes("429") ||
      errorMessage.toLowerCase().includes("rate limit");

    return (
      <div
        className="ml-surface p-6 sm:p-8"
        style={{ borderColor: "var(--danger-border)" }}
      >
        <div className="flex items-start gap-3">
          <AlertCircle
            className="w-5 h-5 shrink-0 mt-0.5"
            style={{ color: "var(--danger)" }}
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <h3 className="text-lg font-bold text-[var(--text)]">
              {isRateLimited ? "Rate Limit Reached" : "Analysis Failed"}
            </h3>
            <p className="text-sm text-[var(--text-muted)] mt-1">
              {errorMessage}
            </p>
            {errorCode && (
              <p className="text-xs text-[var(--text-muted)] mt-2">
                Error code: {errorCode}
              </p>
            )}

            {rateLimitCountdown !== null && (
              <div
                className="mt-4 rounded-[var(--radius-s)] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm"
                style={{
                  color: "var(--warning)",
                  backgroundColor: "var(--warning-bg)",
                  border: "1px solid var(--warning-border)",
                }}
              >
                <span className="inline-flex items-center gap-2 font-semibold">
                  <Clock className="w-4 h-4" aria-hidden="true" />
                  Rate limit reached — automatic retry in{" "}
                  <span className="font-extrabold tabular-nums">
                    {rateLimitCountdown}s
                  </span>
                </span>
                <button
                  type="button"
                  onClick={onCancelCountdown}
                  className="underline font-semibold cursor-pointer"
                >
                  Cancel auto-retry
                </button>
              </div>
            )}

            {autoRetriedOnce && rateLimitCountdown === null && isRateLimited && (
              <p className="mt-2 text-xs text-[var(--text-muted)]">
                Automatic retry already attempted; please wait a moment and
                retry manually.
              </p>
            )}

            <button
              type="button"
              onClick={onRunAnalysis}
              className="ml-btn-vermilion mt-5 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold cursor-pointer"
            >
              Retry Market Analysis
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!isRunning && !report && !plan) {
    return (
      <PreRunSpecimen
        input={input}
        onRunAnalysis={onRunAnalysis}
        onOpenInspector={() => onOpenInspector("plan")}
      />
    );
  }

  const allClaims = report
    ? [
        ...report.sections.demand,
        ...report.sections.competitors,
        ...report.sections.requirements,
        ...report.sections.buyers,
      ]
    : [];
  const rejectedClaims = allClaims.filter((c) => c.status === "rejected");
  const uncheckedClaims = allClaims.filter((c) => c.status === "unchecked");
  const fr = report?.finalReport;

  const handleDownloadMarkdown = () => {
    if (!report) return;
    const md = buildReportMarkdown(report);
    const slug = slugifyFilename(
      `${report.input.product}-${report.input.targetMarket}`
    );
    downloadTextFile(
      `marketlens-report-${slug}.md`,
      md,
      "text/markdown;charset=utf-8"
    );
  };

  const handleDownloadJson = () => {
    if (!report) return;
    const slug = slugifyFilename(
      `${report.input.product}-${report.input.targetMarket}`
    );
    downloadTextFile(
      `marketlens-report-${slug}.json`,
      JSON.stringify(report, null, 2),
      "application/json;charset=utf-8"
    );
  };

  const anchorPills = [
    { id: "report-summary", label: "Summary" },
    ...(fr && fr.keyOpportunities.length > 0
      ? [{ id: "report-opportunities", label: "Opportunities" }]
      : []),
    ...(fr && fr.keyRisks.length > 0
      ? [{ id: "report-risks", label: "Risks" }]
      : []),
    { id: "section-demand", label: "01 Demand" },
    { id: "section-competitors", label: "02 Competitors" },
    { id: "section-requirements", label: "03 Import Rules" },
    { id: "section-buyers", label: "04 Buyers" },
  ];

  return (
    <div className="space-y-6">
      {/* Calm 4-stage live progress card while streaming */}
      {isRunning && (
        <LiveStagesCard
          input={input}
          plan={plan}
          traces={traces}
          onOpenInspector={onOpenInspector}
        />
      )}

      {rateLimitCountdown !== null && (
        <div
          className="no-print ml-surface px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm"
          style={{
            color: "var(--warning)",
            backgroundColor: "var(--warning-bg)",
            borderColor: "var(--warning-border)",
          }}
        >
          <span className="inline-flex items-center gap-2 font-semibold">
            <Clock className="w-4 h-4" aria-hidden="true" />
            Rate limit reached — retrying automatically in{" "}
            <span className="font-extrabold tabular-nums">
              {rateLimitCountdown}s
            </span>
          </span>
          <button
            type="button"
            onClick={onCancelCountdown}
            className="underline font-semibold cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Sticky Executive Report Summary & Quick-Jump Anchor Bar */}
      {report && (
        <div className="ml-surface p-6 sm:p-7 space-y-5 lg:sticky lg:top-[84px] lg:z-20">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm text-[var(--text-muted)]">
                <span className="font-semibold text-[var(--text)]">
                  {report.input.originCountry} → {report.input.targetMarket}
                </span>
                <span aria-hidden="true">·</span>
                <span className="capitalize">
                  {report.input.businessSize} business
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {new Date(report.createdAt).toLocaleString()}
                </span>
                {report.verificationSummary && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-bold text-[var(--vermilion-deep)] tabular-nums">
                      {report.verificationSummary.verified}/
                      {report.verificationSummary.totalClaims} claims verified ·{" "}
                      {report.verificationSummary.rejected} removed
                    </span>
                  </>
                )}
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-[var(--text)]">
                {report.input.product}
              </h2>
            </div>

            <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onOpenInspector("trace")}
                className="ml-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileSearch className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Inspect Verification &amp; JSON</span>
              </button>

              <motion.button
                type="button"
                whileHover={prefersReduced ? undefined : { y: -1 }}
                whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                onClick={handleDownloadMarkdown}
                className="ml-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Markdown</span>
              </motion.button>
              <motion.button
                type="button"
                whileHover={prefersReduced ? undefined : { y: -1 }}
                whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                onClick={handleDownloadJson}
                className="ml-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>JSON</span>
              </motion.button>
              <motion.button
                type="button"
                whileHover={prefersReduced ? undefined : { y: -1 }}
                whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                onClick={() => window.print()}
                className="ml-btn-primary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Print / Save as PDF</span>
              </motion.button>
            </div>
          </div>

          {/* Quick-jump anchor pills */}
          <nav
            aria-label="Report section jump links"
            className="no-print flex flex-wrap items-center gap-1.5 pt-3 border-t border-[var(--line)]"
          >
            {anchorPills.map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={() => scrollToAnchor(pill.id)}
                className="px-3 py-1.5 rounded-full text-xs font-semibold bg-[var(--surface)] text-[var(--text)] border border-[var(--line)] hover:border-[var(--vermilion)] hover:text-[var(--vermilion-deep)] transition-colors cursor-pointer whitespace-nowrap"
              >
                {pill.label}
              </button>
            ))}
          </nav>

          {/* Visible mandatory official authority confirmation notice */}
          <div
            className="rounded-[var(--radius-s)] px-4 py-2.5 flex items-center gap-2.5 text-xs sm:text-sm font-semibold"
            style={{
              color: "var(--warning)",
              backgroundColor: "var(--warning-bg)",
              border: "1px solid var(--warning-border)",
            }}
          >
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              Import requirements should be confirmed with the official
              authority before shipping.
            </span>
          </div>

          {report.timedOut && (
            <div
              className="rounded-[var(--radius-s)] px-4 py-2.5 flex items-start gap-2.5 text-xs sm:text-sm"
              style={{
                color: "var(--warning)",
                backgroundColor: "var(--warning-bg)",
                border: "1px solid var(--warning-border)",
              }}
            >
              <Clock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <span className="font-bold">Partial run: </span>
                <span>
                  {report.partialRunReason ||
                    "Run reached the timeout limit and returned partial verified results."}
                </span>
              </div>
            </div>
          )}

          {anyFallbackUsed && (
            <div className="rounded-[var(--radius-s)] border border-[var(--line)] bg-[var(--surface)] px-4 py-2.5 text-xs sm:text-sm text-[var(--text-muted)]">
              <span className="font-bold text-[var(--text)]">
                Fallback model notice:{" "}
              </span>
              One or more research steps automatically switched to the backup
              model after repeated primary retries.
            </div>
          )}

          {report.status === "partial_failure" && !report.timedOut && (
            <div
              className="rounded-[var(--radius-s)] px-4 py-2.5 flex items-start gap-2.5 text-xs sm:text-sm"
              style={{
                color: "var(--warning)",
                backgroundColor: "var(--warning-bg)",
                border: "1px solid var(--warning-border)",
              }}
            >
              <AlertCircle
                className="w-4 h-4 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div>
                <span className="font-bold">Partial completion: </span>
                One or more market areas encountered an error while the
                remaining areas completed. Verified findings are shown below.
              </div>
            </div>
          )}
        </div>
      )}

      {/* 1. Verification Summary */}
      {report?.verificationSummary && (
        <VerificationSummaryBanner
          summary={report.verificationSummary}
          reportId={report.reportId}
        />
      )}

      {/* 2. Executive Summary */}
      {report && (
        <ScrollReveal>
          <section
            id="report-summary"
            className="ml-surface p-6 sm:p-8 space-y-3 scroll-mt-36"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--line)]">
              <h3 className="text-lg font-extrabold text-[var(--text)]">
                Executive Summary
              </h3>
              {fr?.droppedSentencesCount ? (
                <span className="text-xs text-[var(--text-muted)] tabular-nums">
                  {fr.droppedSentencesCount} unreferenced sentence(s) filtered
                </span>
              ) : null}
            </div>

            {fr && fr.insufficientEvidence ? (
              <p className="rounded-[var(--radius-s)] bg-[var(--surface)] border border-[var(--line)] px-4 py-3 text-sm sm:text-base text-[var(--text)] font-medium">
                {fr.noticeMessage ||
                  "Not enough verified information to summarise"}
              </p>
            ) : fr && fr.executiveSummary.length > 0 ? (
              <CitedSentenceList
                items={fr.executiveSummary}
                onSelectClaim={handleSelectClaim}
              />
            ) : (
              <p className="text-sm sm:text-base text-[var(--text-muted)]">
                {report.executiveSummary ||
                  "Not enough verified information to summarise"}
              </p>
            )}
          </section>
        </ScrollReveal>
      )}

      {/* 3. Key Opportunities */}
      {fr && fr.keyOpportunities.length > 0 && (
        <ScrollReveal>
          <section
            id="report-opportunities"
            className="ml-surface p-6 sm:p-8 space-y-3 scroll-mt-36"
          >
            <div className="pb-3 border-b border-[var(--line)]">
              <h3 className="text-lg font-extrabold text-[var(--text)]">
                Key Opportunities
              </h3>
            </div>
            <CitedSentenceList
              items={fr.keyOpportunities}
              onSelectClaim={handleSelectClaim}
            />
          </section>
        </ScrollReveal>
      )}

      {/* 4. Key Risks */}
      {fr && fr.keyRisks.length > 0 && (
        <ScrollReveal>
          <section
            id="report-risks"
            className="ml-surface p-6 sm:p-8 space-y-3 scroll-mt-36"
          >
            <div className="pb-3 border-b border-[var(--line)]">
              <h3 className="text-lg font-extrabold text-[var(--text)]">
                Key Risks
              </h3>
            </div>
            <CitedSentenceList
              items={fr.keyRisks}
              onSelectClaim={handleSelectClaim}
            />
          </section>
        </ScrollReveal>
      )}

      {/* 5. The four evidence sections (rendered when report or plan exists) */}
      {(report || plan) && (
        <>
          <SectionBlock
            id="section-demand"
            indexLabel="01."
            title="Demand"
            subtitle="Market size, import volumes, pricing bands, and growth trends"
            claims={report?.sections.demand ?? []}
            gaps={report?.gaps.demand ?? []}
            agentTrace={demandTrace}
            agentError={demandError}
            isRunning={isRunning}
            isVerifying={isVerifying}
            highlightedClaimId={highlightedClaimId}
          />

          <SectionBlock
            id="section-competitors"
            indexLabel="02."
            title="Competitors"
            subtitle="Active suppliers, exporting countries, price points, and sales channels"
            claims={report?.sections.competitors ?? []}
            gaps={report?.gaps.competitors ?? []}
            agentTrace={competitorTrace}
            agentError={competitorError}
            isRunning={isRunning}
            isVerifying={isVerifying}
            highlightedClaimId={highlightedClaimId}
          />

          <SectionBlock
            id="section-requirements"
            indexLabel="03."
            title="Import requirements"
            subtitle="Import rules, customs duties, labeling, product safety certifications, and restrictions"
            claims={report?.sections.requirements ?? []}
            gaps={report?.gaps.requirements ?? []}
            agentTrace={requirementsTrace}
            agentError={requirementsError}
            isRunning={isRunning}
            isVerifying={isVerifying}
            highlightedClaimId={highlightedClaimId}
            showOfficialRequirementCallout
          />

          <SectionBlock
            id="section-buyers"
            indexLabel="04."
            title="Buyer segments"
            subtitle="Target B2B/B2C buyer profiles, procurement channels, MOQs, and buying criteria"
            claims={report?.sections.buyers ?? []}
            gaps={report?.gaps.buyers ?? []}
            agentTrace={buyerTrace}
            agentError={buyerError}
            isRunning={isRunning}
            isVerifying={isVerifying}
            highlightedClaimId={highlightedClaimId}
          />
        </>
      )}

      {/* 6. Suggested Next Steps */}
      {fr && fr.suggestedNextSteps.length > 0 && (
        <ScrollReveal>
          <section className="ml-surface p-6 sm:p-8 space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-[var(--line)]">
              <h3 className="text-lg font-extrabold text-[var(--text)]">
                Suggested Next Steps
              </h3>
              <span className="text-xs text-[var(--text-muted)]">
                Practical recommendations motivated by verified claims
              </span>
            </div>
            <CitedSentenceList
              items={fr.suggestedNextSteps}
              onSelectClaim={handleSelectClaim}
              isSuggestions
            />
          </section>
        </ScrollReveal>
      )}

      {/* 7. What We Could Not Find */}
      {fr && fr.whatWeCouldNotFind.length > 0 && (
        <ScrollReveal>
          <section className="ml-surface p-6 sm:p-8 space-y-3">
            <div className="pb-3 border-b border-[var(--line)]">
              <h3 className="text-lg font-extrabold text-[var(--text)]">
                What We Could Not Find
              </h3>
            </div>
            <ul className="space-y-2.5">
              {fr.whatWeCouldNotFind.map((item, idx) => (
                <li
                  key={`missing-${idx}`}
                  className="rounded-[var(--radius-s)] bg-[var(--surface)] border border-[var(--line)] px-4 py-3 text-sm text-[var(--text)] leading-relaxed"
                >
                  {sanitizeDisplayText(item)}
                </li>
              ))}
            </ul>
          </section>
        </ScrollReveal>
      )}

      {/* 8. Removed claims & 9. Could not be checked */}
      {report && (
        <>
          <RemovedClaimsSection claims={rejectedClaims} />
          <UncheckedClaimsSection claims={uncheckedClaims} />
        </>
      )}
    </div>
  );
}
