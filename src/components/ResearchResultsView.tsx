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
  FileText,
  HelpCircle,
  Loader2,
  Newspaper,
  Play,
  Printer,
  Search,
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
import { ScrollReveal, usePrefersReducedMotion } from "./MotionPrimitives";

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
}

function SourceTypeLabel({ sourceType }: { sourceType: SourceType }) {
  switch (sourceType) {
    case "official":
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 whitespace-nowrap shrink-0">
          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Official</span>
        </span>
      );
    case "industry":
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 whitespace-nowrap shrink-0">
          <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Industry</span>
        </span>
      );
    case "news":
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 whitespace-nowrap shrink-0">
          <Newspaper className="w-3.5 h-3.5" aria-hidden="true" />
          <span>News</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 whitespace-nowrap shrink-0">
          <FileText className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Other</span>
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
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 whitespace-nowrap shrink-0">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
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
                : "translate-y-0 opacity-100 text-slate-500"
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
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 whitespace-nowrap shrink-0">
        <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Partially supported</span>
      </span>
    );
  }

  if (status === "rejected") {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700 whitespace-nowrap shrink-0">
        <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Removed</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 whitespace-nowrap shrink-0">
      <HelpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Could not check</span>
    </span>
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
        className="ml-surface rounded-xl p-6"
        aria-labelledby="verification-summary-heading"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-3 pb-4 border-b border-slate-200">
          <div>
            <h3
              id="verification-summary-heading"
              className="text-base font-semibold text-slate-900"
            >
              Source Verification Summary
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Deterministic quote and numeric audit across fetched sources
            </p>
          </div>
          <p className="text-xs text-slate-500 tabular-nums">
            {summary.totalClaims} claims audited
          </p>
        </div>

        <div className="mt-5 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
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
                  stroke="#F1F5F9"
                  strokeWidth="10"
                />
                <circle
                  cx="70"
                  cy="70"
                  r={radius}
                  fill="none"
                  stroke="#E5432A"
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
                  className="text-3xl font-bold text-slate-900 tabular-nums leading-none"
                >
                  {animatedPct}%
                </span>
                <span className="text-xs text-slate-500 mt-1 font-medium">
                  Verified
                </span>
              </div>
            </div>
          </div>

          <div className="md:col-span-8 grid grid-cols-2 gap-3">
            <motion.div
              whileHover={prefersReduced ? undefined : { y: -2 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 transition-colors hover:bg-white hover:border-emerald-200"
            >
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-600">
                <span>Verified</span>
                <CheckCircle2
                  className="w-4 h-4 text-emerald-600"
                  aria-hidden="true"
                />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                <span className="sr-only">{summary.verified}</span>
                <span aria-hidden="true">{counts.verified}</span>
              </div>
            </motion.div>

            <motion.div
              whileHover={prefersReduced ? undefined : { y: -2 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 transition-colors hover:bg-white hover:border-amber-200"
            >
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-600">
                <span>Partially supported</span>
                <AlertTriangle
                  className="w-4 h-4 text-amber-600"
                  aria-hidden="true"
                />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                <span className="sr-only">{summary.verifiedPartial}</span>
                <span aria-hidden="true">{counts.verifiedPartial}</span>
              </div>
            </motion.div>

            <motion.div
              whileHover={prefersReduced ? undefined : { y: -2 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 transition-colors hover:bg-white hover:border-red-200"
            >
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-600">
                <span>Removed</span>
                <XCircle className="w-4 h-4 text-red-600" aria-hidden="true" />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
                <span className="sr-only">{summary.rejected}</span>
                <span aria-hidden="true">{counts.rejected}</span>
              </div>
            </motion.div>

            <motion.div
              whileHover={prefersReduced ? undefined : { y: -2 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-lg border border-slate-200 bg-slate-50/70 p-4 transition-colors hover:bg-white hover:border-slate-300"
            >
              <div className="flex items-center justify-between gap-2 text-xs font-medium text-slate-600">
                <span>Could not be checked</span>
                <HelpCircle
                  className="w-4 h-4 text-slate-400"
                  aria-hidden="true"
                />
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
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
    <ul className="divide-y divide-slate-100">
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
          className="py-3.5 first:pt-1 last:pb-1 text-sm text-slate-800 leading-relaxed"
        >
          <p>
            {isSuggestions && !/^suggested\b/i.test(item.text) && (
              <span className="font-semibold text-[#C9351F] mr-1.5">
                Suggestion:
              </span>
            )}
            {sanitizeDisplayText(item.text)}
          </p>
          {item.claimIds.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {item.claimIds.map((claimId) => (
                <motion.button
                  key={claimId}
                  type="button"
                  whileHover={prefersReduced ? undefined : { y: -1 }}
                  whileTap={prefersReduced ? undefined : { scale: 0.96 }}
                  onClick={() => onSelectClaim(claimId)}
                  className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-[#C9351F] hover:border-[#E5432A]/60 hover:bg-orange-50/70 transition-colors cursor-pointer"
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
      className={`rounded-lg border p-4 transition-colors ${
        isHighlighted
          ? "border-[#E5432A] ring-2 ring-[#E5432A]/25 bg-orange-50/35"
          : "border-slate-200 bg-white hover:border-slate-300"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex-1 min-w-[240px] space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-medium text-slate-400 tabular-nums">
              {claim.id}
            </span>
            <span aria-hidden="true">·</span>
            <SourceTypeLabel sourceType={claim.sourceType} />
          </div>
          <p className="text-sm text-slate-900 leading-relaxed pt-0.5">
            {sanitizeDisplayText(claim.text)}
          </p>
        </div>

        <div className="shrink-0">
          <VerificationStatusText status={claim.status} />
        </div>
      </div>

      {claim.status === "verified_partial" && claim.verifierReason && (
        <div className="mt-3 rounded-md border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900">
          <span className="font-semibold">Verifier note: </span>
          {sanitizeDisplayText(claim.verifierReason)}
        </div>
      )}

      {claim.section === "requirements" && claim.needsOfficialConfirmation && (
        <div className="mt-3 rounded-md border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs font-medium text-amber-900 flex items-center gap-2">
          <AlertTriangle
            className="w-3.5 h-3.5 text-amber-700 shrink-0"
            aria-hidden="true"
          />
          <span>
            Confirm with the official authority — sourced from{" "}
            {claim.sourceType} documentation rather than an official government
            or customs portal.
          </span>
        </div>
      )}

      <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 font-medium text-slate-800 hover:text-[#C9351F] hover:underline underline-offset-2 transition-colors min-w-0 max-w-full"
          >
            <span className="truncate max-w-[280px] print:max-w-none print:whitespace-normal">
              {cleanTitle}
            </span>
            <ExternalLink
              className="no-print w-3 h-3 shrink-0 text-slate-400"
              aria-hidden="true"
            />
          </a>

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            className="no-print inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors"
          >
            {expanded ? (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{expanded ? "Hide passage" : "Supporting passage"}</span>
          </button>
        </div>

        <span className="text-[11px] tabular-nums text-slate-500 whitespace-nowrap shrink-0">
          {Math.round(claim.confidence * 100)}% confidence
        </span>
      </div>

      {/* Visible source URL strictly for print / PDF */}
      <p className="hidden print:block mt-1.5 text-[11px] text-black break-all">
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
            <div className="mt-3 rounded-lg bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 text-xs text-slate-700 space-y-1.5">
              <blockquote className="leading-relaxed italic">
                &ldquo;{passage}&rdquo;
              </blockquote>
              {claim.verifierReason && claim.status === "verified" && (
                <p className="text-slate-500 not-italic text-[11px]">
                  Verifier check: {sanitizeDisplayText(claim.verifierReason)}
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
          <p className="text-black not-italic text-[11px]">
            Verifier check: {sanitizeDisplayText(claim.verifierReason)}
          </p>
        )}
      </div>
    </motion.li>
  );
}

function SectionBlock({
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
      <section className="ml-surface rounded-xl p-6">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200">
          <div>
            <h3 className="text-base font-semibold text-slate-900 tracking-tight">
              <span className="text-[#E5432A] tabular-nums mr-2">
                {indexLabel}
              </span>
              {title}
            </h3>
            <p className="text-xs text-slate-500 mt-1">{subtitle}</p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {showFilterControls && (
              <div
                role="group"
                aria-label={`Filter ${title} claims`}
                className="no-print inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 border border-slate-200/80"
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
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        active
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            )}

            <div className="text-xs text-slate-500 tabular-nums flex items-center gap-2 whitespace-nowrap">
              <span>{keptClaims.length} verified</span>
              <span aria-hidden="true">·</span>
              <span>{gaps.length} gaps</span>
            </div>
          </div>
        </div>

        {agentError && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 flex items-start gap-2.5">
            <AlertCircle
              className="w-4 h-4 text-red-600 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="text-xs text-red-900 min-w-0">
              <p className="font-semibold">
                {agentError.agentName} failed ({agentError.code})
              </p>
              <p className="mt-0.5 text-red-800">{agentError.message}</p>
            </div>
          </div>
        )}

        {isAgentActive && keptClaims.length === 0 && !agentError && (
          <div className="mt-5 space-y-4" aria-busy="true">
            <div className="flex items-center gap-2 text-xs text-[#C9351F] font-medium">
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              <span>
                {isVerifying
                  ? `Verifying ${title.toLowerCase()} claims against source pages...`
                  : agentTrace?.status === "queued"
                    ? `Queued in request pipeline for ${title.toLowerCase()}...`
                    : agentTrace?.status === "retrying"
                      ? `Retrying ${agentTrace.agentName} with search grounding...`
                      : `Searching web sources for ${title.toLowerCase()}...`}
              </span>
            </div>
            <div className="space-y-3 animate-pulse">
              <div className="h-4 w-11/12 bg-slate-100 rounded" />
              <div className="h-14 w-full bg-slate-100 rounded-lg" />
            </div>
          </div>
        )}

        {!isAgentActive && !agentError && keptClaims.length === 0 && (
          <p className="mt-4 text-sm text-slate-500">
            No verified or partially supported claims remained after source-page
            verification.
          </p>
        )}

        {filteredClaims.length > 0 && (
          <motion.ul layout={!prefersReduced} className="space-y-3 mt-4">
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

        <div className="mt-6 pt-4 border-t border-slate-200">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
            <HelpCircle
              className="w-3.5 h-3.5 text-slate-400"
              aria-hidden="true"
            />
            <span>Research Gaps ({gaps.length})</span>
          </div>

          {gaps.length === 0 ? (
            <p className="mt-1.5 text-xs text-slate-500">
              No unanswered questions recorded in this section.
            </p>
          ) : (
            <ul className="mt-2.5 space-y-2">
              {gaps.map((gap) => (
                <li
                  key={gap.id}
                  className="rounded-lg bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 text-xs"
                >
                  <p className="font-medium text-slate-800">{gap.question}</p>
                  <p className="text-slate-600 mt-0.5">{gap.reason}</p>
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
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <label htmlFor={id} className="cursor-pointer">
            {label}
          </label>
          <span className="text-xs font-medium text-slate-500 tabular-nums">
            · {count}
          </span>
        </div>
        <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
      </div>

      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={onToggle}
        className={`no-print relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
          checked ? "bg-[#E5432A]" : "bg-slate-200 hover:bg-slate-300"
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
      <section className="ml-surface rounded-xl p-5 sm:p-6">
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
              <div className="mt-4 pt-4 border-t border-slate-200">
                {claims.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No claims were rejected during source verification.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {claims.map((claim) => {
                      const url = safeHttpUrl(claim.sourceUrl);
                      return (
                        <li
                          key={claim.id}
                          className="rounded-lg bg-slate-50 border border-slate-200/80 p-3.5 text-xs space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-slate-500 font-medium">
                              {SECTION_LABELS[claim.section]} · {claim.id}
                            </span>
                            <div className="flex items-center gap-3">
                              <SourceTypeLabel sourceType={claim.sourceType} />
                              <VerificationStatusText status={claim.status} />
                            </div>
                          </div>
                          <p className="text-sm text-slate-800">
                            {sanitizeDisplayText(claim.text)}
                          </p>
                          <p className="text-red-700 font-medium">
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
                            className="inline-flex items-center gap-1 text-[#C9351F] hover:underline break-all"
                          >
                            <span>{sanitizeDisplayText(claim.sourceTitle)}</span>
                            <ExternalLink
                              className="w-3 h-3"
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
                    <p className="text-[11px] text-black break-all">
                      URL: {url}
                    </p>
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
      <section className="ml-surface rounded-xl p-5 sm:p-6">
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
              <div className="mt-4 pt-4 border-t border-slate-200">
                {claims.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    All discovered source pages were reachable and checked.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {claims.map((claim) => {
                      const url = safeHttpUrl(claim.sourceUrl);
                      return (
                        <li
                          key={claim.id}
                          className="rounded-lg bg-slate-50 border border-slate-200/80 p-3.5 text-xs space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-slate-500 font-medium">
                              {SECTION_LABELS[claim.section]} · {claim.id}
                            </span>
                            <div className="flex items-center gap-3">
                              <SourceTypeLabel sourceType={claim.sourceType} />
                              <VerificationStatusText status={claim.status} />
                            </div>
                          </div>
                          <p className="text-sm text-slate-800">
                            {sanitizeDisplayText(claim.text)}
                          </p>
                          <p className="text-slate-600">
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
                            className="inline-flex items-center gap-1 text-[#C9351F] hover:underline break-all"
                          >
                            <span>{sanitizeDisplayText(claim.sourceTitle)}</span>
                            <ExternalLink
                              className="w-3 h-3"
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
                    <p className="text-[11px] text-black break-all">
                      URL: {url}
                    </p>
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

  const plannerTrace = traces.find((t) => t.agentName === "PlannerAgent");
  const demandTrace = traces.find((t) => t.agentName === "DemandAgent");
  const competitorTrace = traces.find((t) => t.agentName === "CompetitorAgent");
  const requirementsTrace = traces.find(
    (t) => t.agentName === "RequirementsAgent"
  );
  const buyerTrace = traces.find((t) => t.agentName === "BuyerAgent");
  const verifierTrace = traces.find((t) => t.agentName === "VerifierAgent");
  const writerTrace = traces.find((t) => t.agentName === "ReportWriterAgent");

  const isVerifying =
    isRunning && Boolean(verifierTrace && verifierTrace.status === "running");

  const isWritingReport =
    isRunning && Boolean(writerTrace && writerTrace.status === "running");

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

  if (!isRunning && !plan && error) {
    const errorMessage = typeof error === "string" ? error : error.message;
    const errorCode = typeof error === "string" ? null : error.code;
    const isRateLimited =
      errorCode === "RATE_LIMITED" ||
      errorMessage.toLowerCase().includes("429") ||
      errorMessage.toLowerCase().includes("rate limit");

    return (
      <div className="ml-surface rounded-xl p-6 border-red-200">
        <div className="flex items-start gap-3">
          <AlertCircle
            className="w-5 h-5 text-red-600 shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <h3 className="text-base font-semibold text-slate-900">
              {isRateLimited ? "Rate Limit Reached" : "Analysis Pipeline Failed"}
            </h3>
            <p className="text-sm text-slate-700 mt-1">{errorMessage}</p>
            {errorCode && (
              <p className="text-xs text-slate-500 mt-2">
                Error code: {errorCode}
              </p>
            )}

            {rateLimitCountdown !== null && (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
                <span className="inline-flex items-center gap-2 font-medium">
                  <Clock className="w-4 h-4 text-amber-700" aria-hidden="true" />
                  Rate limit reached — automatic retry in{" "}
                  <span className="font-bold tabular-nums">
                    {rateLimitCountdown}s
                  </span>
                </span>
                <button
                  type="button"
                  onClick={onCancelCountdown}
                  className="text-amber-800 underline hover:text-amber-950 cursor-pointer"
                >
                  Cancel auto-retry
                </button>
              </div>
            )}

            {autoRetriedOnce && rateLimitCountdown === null && isRateLimited && (
              <p className="mt-2 text-xs text-slate-500">
                Automatic retry already attempted; please wait a moment and
                retry manually.
              </p>
            )}

            <button
              type="button"
              onClick={onRunAnalysis}
              className="ml-btn-primary mt-4 inline-flex items-center gap-2 rounded-lg px-5 py-2 text-xs font-semibold cursor-pointer"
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
      <div className="ml-surface rounded-xl p-8 md:p-10">
        <div className="max-w-xl">
          <div className="flex items-center gap-2 text-xs font-medium text-[#E5432A]">
            <Search className="w-4 h-4" aria-hidden="true" />
            <span>Multi-Agent Grounded &amp; Verified Research</span>
          </div>
          <h3 className="text-xl font-semibold text-slate-900 tracking-tight mt-2 text-balance">
            Run 4 parallel research agents + source verification + report
            assembly
          </h3>
          <p className="text-sm text-slate-600 leading-relaxed mt-2">
            MarketLens generates a 4-task ResearchPlan, runs{" "}
            <span className="font-medium text-slate-900">DemandAgent</span>,{" "}
            <span className="font-medium text-slate-900">CompetitorAgent</span>,{" "}
            <span className="font-medium text-slate-900">
              RequirementsAgent
            </span>
            , and <span className="font-medium text-slate-900">BuyerAgent</span>{" "}
            in parallel, verifies every claim against the fetched source page
            via <span className="font-medium text-slate-900">VerifierAgent</span>
            , and builds a cited export report via{" "}
            <span className="font-medium text-slate-900">
              ReportWriterAgent
            </span>
            .
          </p>

          <div className="mt-6 pt-5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
              <span className="font-medium text-slate-800">{input.product}</span>
              <span aria-hidden="true">·</span>
              <span>
                {input.originCountry} to {input.targetMarket}
              </span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{input.businessSize}</span>
            </div>

            <motion.button
              type="button"
              onClick={onRunAnalysis}
              whileHover={prefersReduced ? undefined : { y: -1 }}
              whileTap={prefersReduced ? undefined : { scale: 0.985 }}
              className="ml-btn-primary inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Run Demo Analysis</span>
            </motion.button>
          </div>
        </div>
      </div>
    );
  }

  if (isRunning && !plan) {
    return (
      <div className="ml-surface rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-sm font-medium text-[#C9351F]">
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
          <span>
            {plannerTrace?.status === "retrying"
              ? "Retrying PlannerAgent..."
              : "PlannerAgent is building the research plan..."}
          </span>
        </div>
        <p className="text-xs text-slate-500">
          Once the 4 research tasks are validated, all four research agents will
          run in parallel followed by source-page verification and final report
          assembly.
        </p>
      </div>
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

  return (
    <div className="space-y-6">
      {/* Live status indicators */}
      {isVerifying && (
        <div className="no-print ml-surface rounded-xl px-5 py-3.5 flex items-center gap-3">
          <Loader2
            className="w-4 h-4 text-[#E5432A] animate-spin shrink-0"
            aria-hidden="true"
          />
          <div className="text-xs text-slate-700">
            <span className="font-semibold text-[#C9351F]">
              VerifierAgent running:{" "}
            </span>
            <span>
              {verifierTrace?.outputSummary ||
                "Fetching source pages and verifying quotes, numbers, and claims..."}
            </span>
          </div>
        </div>
      )}

      {isWritingReport && (
        <div className="no-print ml-surface rounded-xl px-5 py-3.5 flex items-center gap-3">
          <Loader2
            className="w-4 h-4 text-[#E5432A] animate-spin shrink-0"
            aria-hidden="true"
          />
          <div className="text-xs text-slate-700">
            <span className="font-semibold text-[#C9351F]">
              ReportWriterAgent running:{" "}
            </span>
            <span>
              Synthesizing executive summary, opportunities, risks, and next
              steps strictly from verified claims...
            </span>
          </div>
        </div>
      )}

      {rateLimitCountdown !== null && (
        <div className="no-print ml-surface rounded-xl border-amber-300 bg-amber-50 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
          <span className="inline-flex items-center gap-2 font-medium">
            <Clock className="w-4 h-4 text-amber-700" aria-hidden="true" />
            Rate limit reached — retrying automatically in{" "}
            <span className="font-bold tabular-nums">
              {rateLimitCountdown}s
            </span>
          </span>
          <button
            type="button"
            onClick={onCancelCountdown}
            className="underline hover:text-amber-950 cursor-pointer"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Report header bar + export buttons + official confirmation note */}
      {report && (
        <div className="ml-surface rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span>
                  {report.input.originCountry} → {report.input.targetMarket}
                </span>
                <span aria-hidden="true">·</span>
                <span className="capitalize">{report.input.businessSize}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {new Date(report.createdAt).toLocaleString()}
                </span>
              </div>
              <h2 className="text-xl font-bold text-slate-900 mt-1">
                {report.input.product}
              </h2>
            </div>

            <div className="no-print flex flex-wrap items-center gap-2 shrink-0">
              <motion.button
                type="button"
                whileHover={prefersReduced ? undefined : { y: -1 }}
                whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                onClick={handleDownloadMarkdown}
                className="ml-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Markdown (.md)</span>
              </motion.button>
              <motion.button
                type="button"
                whileHover={prefersReduced ? undefined : { y: -1 }}
                whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                onClick={handleDownloadJson}
                className="ml-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>JSON (.json)</span>
              </motion.button>
              <motion.button
                type="button"
                whileHover={prefersReduced ? undefined : { y: -1 }}
                whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                onClick={() => window.print()}
                className="ml-btn-primary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Print / Save as PDF</span>
              </motion.button>
            </div>
          </div>

          {/* Visible mandatory official authority confirmation notice */}
          <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-4 py-2.5 flex items-center gap-2.5 text-xs font-medium text-amber-900">
            <AlertTriangle
              className="w-4 h-4 text-amber-700 shrink-0"
              aria-hidden="true"
            />
            <span>
              Import requirements should be confirmed with the official
              authority before shipping.
            </span>
          </div>

          {report.timedOut && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 flex items-start gap-2.5 text-xs text-amber-900">
              <Clock
                className="w-4 h-4 text-amber-700 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div>
                <span className="font-semibold">Partial run: </span>
                <span>
                  {report.partialRunReason ||
                    "Run reached the timeout limit and returned partial verified results."}
                </span>
              </div>
            </div>
          )}

          {anyFallbackUsed && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-700">
              <span className="font-semibold text-slate-900">
                Fallback model notice:{" "}
              </span>
              The primary model encountered repeated errors on one or more steps
              and automatically switched to the fallback model.
            </div>
          )}

          {report.status === "partial_failure" && !report.timedOut && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 flex items-start gap-2.5 text-xs text-amber-900">
              <AlertCircle
                className="w-4 h-4 text-amber-700 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div>
                <span className="font-semibold">Partial completion: </span>
                One or more research agents encountered an error while the
                remaining agents completed. Surviving verified claims are shown
                below.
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
          <section className="ml-surface rounded-xl p-6 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">
                Executive Summary
              </h3>
              {fr?.droppedSentencesCount ? (
                <span className="text-xs text-slate-500 tabular-nums">
                  {fr.droppedSentencesCount} unreferenced sentence(s) filtered
                </span>
              ) : null}
            </div>

            {fr && fr.insufficientEvidence ? (
              <p className="rounded-lg bg-slate-50 border border-slate-200/80 px-4 py-3 text-sm text-slate-700 font-medium">
                {fr.noticeMessage ||
                  "Not enough verified information to summarise"}
              </p>
            ) : fr && fr.executiveSummary.length > 0 ? (
              <CitedSentenceList
                items={fr.executiveSummary}
                onSelectClaim={handleSelectClaim}
              />
            ) : (
              <p className="text-sm text-slate-600">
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
          <section className="ml-surface rounded-xl p-6 space-y-3">
            <div className="pb-3 border-b border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">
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
          <section className="ml-surface rounded-xl p-6 space-y-3">
            <div className="pb-3 border-b border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">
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

      {/* 5. The four evidence sections */}
      <SectionBlock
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
      />

      <SectionBlock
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

      {/* 6. Suggested Next Steps */}
      {fr && fr.suggestedNextSteps.length > 0 && (
        <ScrollReveal>
          <section className="ml-surface rounded-xl p-6 space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3 border-b border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">
                Suggested Next Steps
              </h3>
              <span className="text-xs text-slate-500">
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
          <section className="ml-surface rounded-xl p-6 space-y-3">
            <div className="pb-3 border-b border-slate-200">
              <h3 className="text-base font-semibold text-slate-900">
                What We Could Not Find
              </h3>
            </div>
            <ul className="space-y-2">
              {fr.whatWeCouldNotFind.map((item, idx) => (
                <li
                  key={`missing-${idx}`}
                  className="rounded-lg bg-slate-50 border border-slate-200/80 px-4 py-2.5 text-xs text-slate-700 leading-relaxed"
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
