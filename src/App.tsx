import { useCallback, useEffect, useRef, useState } from "react";
import { Clock, FileText } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { AgentTracePanel } from "./components/AgentTracePanel";
import { AnalysisBriefForm } from "./components/AnalysisBriefForm";
import { EvalView } from "./components/EvalView";
import {
  ScrollProgressBar,
  ScrollReveal,
  usePrefersReducedMotion,
} from "./components/MotionPrimitives";
import { ReportSkeletonView } from "./components/ReportSkeletonView";
import { ResearchPlanView } from "./components/ResearchPlanView";
import { ResearchResultsView } from "./components/ResearchResultsView";
import { SchemaInspectorView } from "./components/SchemaInspectorView";
import { streamMarketPlan } from "./lib/streamPlan";
import type {
  AgentError,
  AgentTrace,
  MarketAnalysisInput,
  ReportSkeleton,
  ResearchPlan,
  RunHistoryItem,
  StoredRunRecord,
} from "./types/marketlens";
import { DEMO_INPUT } from "./types/marketlens";

type ActiveTab = "findings" | "plan" | "report" | "json";
type RouteView = "workspace" | "eval";

const HERO_HEADLINE = "Every claim checked against its source";

const WORKSPACE_TABS: { id: ActiveTab; label: string }[] = [
  { id: "findings", label: "Report & Findings" },
  { id: "plan", label: "Research Plan" },
  { id: "report", label: "Report Skeleton" },
  { id: "json", label: "JSON & Schemas" },
];

function AnimatedHeadline({ text }: { text: string }) {
  const prefersReduced = usePrefersReducedMotion();
  const words = text.split(" ");

  if (prefersReduced) {
    return (
      <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight mt-2 text-balance">
        {text}
      </h1>
    );
  }

  return (
    <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight mt-2 text-balance">
      <span className="sr-only">{text}</span>
      <span
        aria-hidden="true"
        className="inline-flex flex-wrap gap-x-[0.26em] gap-y-0.5"
      >
        {words.map((word, idx) => (
          <span
            key={`${word}-${idx}`}
            className="inline-block overflow-hidden align-bottom py-0.5"
          >
            <motion.span
              className="inline-block"
              initial={{ y: "105%", opacity: 0 }}
              animate={{ y: "0%", opacity: 1 }}
              transition={{
                duration: 0.45,
                delay: idx * 0.05,
                ease: [0.16, 1, 0.3, 1],
              }}
            >
              {word}
            </motion.span>
          </span>
        ))}
      </span>
    </h1>
  );
}

function isRateLimitFailure(error: AgentError | string | null): boolean {
  if (!error) return false;
  if (typeof error !== "string") {
    if (error.code === "RATE_LIMITED") return true;
  }
  const msg = typeof error === "string" ? error : error.message;
  const lower = msg.toLowerCase();
  return (
    lower.includes("429") ||
    lower.includes("rate limit") ||
    lower.includes("quota") ||
    lower.includes("resource_exhausted")
  );
}

export default function App() {
  const prefersReduced = usePrefersReducedMotion();
  const [route, setRoute] = useState<RouteView>(() =>
    typeof window !== "undefined" && window.location.pathname === "/eval"
      ? "eval"
      : "workspace"
  );
  const [input, setInput] = useState<MarketAnalysisInput>(DEMO_INPUT);
  const [activeTab, setActiveTab] = useState<ActiveTab>("findings");
  const [isRunning, setIsRunning] = useState(false);
  const [traces, setTraces] = useState<AgentTrace[]>([]);
  const [plan, setPlan] = useState<ResearchPlan | null>(null);
  const [report, setReport] = useState<ReportSkeleton | null>(null);
  const [error, setError] = useState<AgentError | string | null>(null);
  const [pastRuns, setPastRuns] = useState<RunHistoryItem[]>([]);
  const [loadingRunId, setLoadingRunId] = useState<string | null>(null);
  const [rateLimitCountdown, setRateLimitCountdown] = useState<number | null>(
    null
  );
  const [autoRetriedOnce, setAutoRetriedOnce] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const handlePop = () => {
      setRoute(window.location.pathname === "/eval" ? "eval" : "workspace");
    };
    window.addEventListener("popstate", handlePop);
    return () => window.removeEventListener("popstate", handlePop);
  }, []);

  const navigateTo = (nextRoute: RouteView) => {
    setRoute(nextRoute);
    const targetPath = nextRoute === "eval" ? "/eval" : "/";
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, "", targetPath);
    }
    window.scrollTo({ top: 0, behavior: prefersReduced ? "auto" : "smooth" });
  };

  const fetchPastRuns = useCallback(async () => {
    try {
      const res = await fetch("/api/runs");
      if (!res.ok) return;
      const data = (await res.json()) as { runs?: RunHistoryItem[] };
      if (Array.isArray(data.runs)) {
        setPastRuns(data.runs);
      }
    } catch {
      // ignore transient history read failure
    }
  }, []);

  useEffect(() => {
    void fetchPastRuns();
  }, [fetchPastRuns]);

  const upsertTrace = (incoming: AgentTrace) => {
    setTraces((prev) => {
      const idx = prev.findIndex((t) => t.id === incoming.id);
      if (idx === -1) return [...prev, incoming];
      const next = [...prev];
      next[idx] = incoming;
      return next;
    });
  };

  const executeAnalysis = useCallback(
    async (isAutoRetry = false) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setRateLimitCountdown(null);
      if (!isAutoRetry) {
        setAutoRetriedOnce(false);
      }

      setIsRunning(true);
      setError(null);
      setPlan(null);
      setReport(null);
      setTraces([]);
      setActiveTab("findings");

      try {
        const result = await streamMarketPlan(input, {
          signal: controller.signal,
          onTrace: upsertTrace,
          onPlan: (incomingPlan) => setPlan(incomingPlan),
        });

        setTraces(result.traces);
        setReport(result.report);
        setPlan(result.researchPlan);
        if (!result.ok && result.error) {
          setError(result.error);
          if (isRateLimitFailure(result.error) && !isAutoRetry) {
            setAutoRetriedOnce(true);
            setRateLimitCountdown(12);
          }
        }
        void fetchPastRuns();
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        const msg =
          err instanceof Error ? err.message : "Failed to run market analysis.";
        setError(msg);
        if (isRateLimitFailure(msg) && !isAutoRetry) {
          setAutoRetriedOnce(true);
          setRateLimitCountdown(12);
        }
      } finally {
        setIsRunning(false);
      }
    },
    [input, fetchPastRuns]
  );

  // Automatic rate-limit retry countdown
  useEffect(() => {
    if (rateLimitCountdown === null) return;
    if (rateLimitCountdown <= 0) {
      setRateLimitCountdown(null);
      void executeAnalysis(true);
      return;
    }
    const timer = window.setTimeout(() => {
      setRateLimitCountdown((prev) => (prev !== null ? prev - 1 : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [rateLimitCountdown, executeAnalysis]);

  const handleOpenSavedRun = async (runId: string) => {
    setLoadingRunId(runId);
    setRateLimitCountdown(null);
    setError(null);
    try {
      const res = await fetch(`/api/runs/${encodeURIComponent(runId)}`);
      if (!res.ok) {
        throw new Error(`Could not load saved run ${runId}.`);
      }
      const record = (await res.json()) as StoredRunRecord;

      const hydratedReport: ReportSkeleton = record.report ?? {
        reportId: record.reportId,
        runId: record.runId,
        createdAt: record.createdAt,
        status: record.status,
        input: record.input,
        researchPlan: record.plan,
        executiveSummary: record.finalReport?.insufficientEvidence
          ? record.finalReport.noticeMessage ||
            "Not enough verified information to summarise"
          : record.finalReport?.executiveSummary.map((s) => s.text).join(" ") ??
            null,
        finalReport: record.finalReport ?? null,
        sections: record.sections,
        gaps: record.gaps,
        verificationSummary: record.summary,
        agentErrors: record.agentErrors ?? [],
        traces: record.trace ?? [],
      };

      setInput(record.input);
      setPlan(record.plan);
      setTraces(record.trace ?? []);
      setReport(hydratedReport);
      setActiveTab("findings");
      navigateTo("workspace");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load saved run."
      );
    } finally {
      setLoadingRunId(null);
    }
  };

  const handleLoadDemo = () => {
    setInput(DEMO_INPUT);
    setError(null);
    setRateLimitCountdown(null);
  };

  const scrollToSection = (id: string, tab?: ActiveTab) => {
    if (route !== "workspace") {
      navigateTo("workspace");
    }
    if (tab) setActiveTab(tab);
    window.setTimeout(() => {
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({ behavior: prefersReduced ? "auto" : "smooth", block: "start" });
      }
    }, 40);
  };

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* Full-bleed sticky top navigation (3-zone contract) */}
      <header className="no-print sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200 relative">
        <div className="max-w-[1360px] mx-auto px-6 sm:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigateTo("workspace");
            }}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 transition-opacity hover:opacity-80"
          >
            MarketLens
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
          >
            <button
              type="button"
              onClick={() => scrollToSection("brief")}
              className="group relative py-1 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Brief</span>
              <span
                aria-hidden="true"
                className="absolute bottom-0 left-0 h-[1.5px] w-full origin-left scale-x-0 bg-slate-900 transition-transform duration-200 ease-out group-hover:scale-x-100"
              />
            </button>
            <button
              type="button"
              onClick={() => scrollToSection("workspace", "findings")}
              className="group relative py-1 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Findings</span>
              <span
                aria-hidden="true"
                className="absolute bottom-0 left-0 h-[1.5px] w-full origin-left scale-x-0 bg-slate-900 transition-transform duration-200 ease-out group-hover:scale-x-100"
              />
            </button>
            <button
              type="button"
              onClick={() => scrollToSection("workspace", "plan")}
              className="group relative py-1 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Research Plan</span>
              <span
                aria-hidden="true"
                className="absolute bottom-0 left-0 h-[1.5px] w-full origin-left scale-x-0 bg-slate-900 transition-transform duration-200 ease-out group-hover:scale-x-100"
              />
            </button>
            <button
              type="button"
              onClick={() => navigateTo("eval")}
              className={`group relative py-1 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                route === "eval" ? "text-slate-900" : ""
              }`}
            >
              <span>Evaluation</span>
              <span
                aria-hidden="true"
                className={`absolute bottom-0 left-0 h-[1.5px] w-full origin-left bg-[#E5432A] transition-transform duration-200 ease-out ${
                  route === "eval"
                    ? "scale-x-100"
                    : "scale-x-0 group-hover:scale-x-100"
                }`}
              />
            </button>
          </nav>

          <div className="flex items-center shrink-0">
            {route === "eval" ? (
              <motion.button
                whileHover={prefersReduced ? undefined : { y: -1 }}
                whileTap={prefersReduced ? undefined : { scale: 0.985 }}
                type="button"
                onClick={() => navigateTo("workspace")}
                className="ml-btn-secondary px-4 py-2 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                Back to Workspace
              </motion.button>
            ) : (
              <motion.button
                whileHover={prefersReduced ? undefined : { y: -1 }}
                whileTap={prefersReduced ? undefined : { scale: 0.985 }}
                type="button"
                onClick={handleLoadDemo}
                disabled={isRunning}
                className="ml-btn-secondary px-4 py-2 text-xs font-medium rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Load Demo Case
              </motion.button>
            )}
          </div>
        </div>
        <ScrollProgressBar />
      </header>

      <main id="top" className="flex-1 w-full print:p-0">
        {route === "eval" ? (
          <div className="max-w-[1360px] mx-auto px-6 sm:px-8 py-8 sm:py-10">
            <EvalView onOpenRun={(runId) => void handleOpenSavedRun(runId)} />
          </div>
        ) : (
          <>
            {/* Edge-to-edge editorial intro band */}
            <div className="no-print border-b border-slate-200 bg-white">
              <div className="max-w-[1360px] mx-auto px-6 sm:px-8 py-8 sm:py-10">
                <div className="max-w-3xl">
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                    <span className="text-[#E5432A] font-semibold">
                      Export Market Intelligence
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Multi-Agent Verification</span>
                  </div>
                  <AnimatedHeadline text={HERO_HEADLINE} />
                  <p className="text-sm sm:text-base text-slate-600 mt-2.5 leading-relaxed max-w-2xl">
                    Plan export research tasks, run four parallel web-grounded
                    agents, audit every claim against its fetched source page,
                    and assemble a cited report.
                  </p>
                </div>
              </div>
            </div>

            {/* Primary workspace */}
            <div className="bg-slate-50/50 flex-1 print:bg-white">
              <div className="max-w-[1360px] mx-auto px-6 sm:px-8 py-8 print:p-0">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start print:block">
                  <aside className="no-print lg:col-span-4 space-y-6">
                    <AnalysisBriefForm
                      value={input}
                      onChange={setInput}
                      onSubmit={() => void executeAnalysis(false)}
                      isRunning={isRunning}
                    />

                    {/* Past runs history panel */}
                    <ScrollReveal>
                      <section
                        className="ml-surface rounded-xl p-5"
                        aria-labelledby="past-runs-heading"
                      >
                        <div className="flex items-baseline justify-between gap-4 pb-3 border-b border-slate-200">
                          <div>
                            <h2
                              id="past-runs-heading"
                              className="text-base font-semibold text-slate-900 tracking-tight"
                            >
                              Past Runs
                            </h2>
                            <p className="text-xs text-slate-500 mt-0.5">
                              Open saved reports without re-running agents
                            </p>
                          </div>
                          <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                            {pastRuns.length} saved
                          </span>
                        </div>

                        {pastRuns.length === 0 ? (
                          <div className="mt-4 rounded-lg bg-slate-50 border border-slate-200/80 py-6 px-4 text-center text-xs text-slate-500">
                            Completed analysis runs will appear here
                            automatically.
                          </div>
                        ) : (
                          <ul className="mt-3 space-y-2 max-h-64 overflow-y-auto pr-1">
                            {pastRuns.slice(0, 12).map((run) => {
                              const isSelected = report?.runId === run.runId;
                              const isLoadingThis = loadingRunId === run.runId;
                              return (
                                <motion.li
                                  key={run.runId}
                                  layout={!prefersReduced}
                                  whileHover={
                                    prefersReduced ? undefined : { y: -1.5 }
                                  }
                                  transition={{
                                    duration: 0.16,
                                    ease: [0.16, 1, 0.3, 1],
                                  }}
                                >
                                  <button
                                    type="button"
                                    disabled={isRunning || isLoadingThis}
                                    onClick={() =>
                                      void handleOpenSavedRun(run.runId)
                                    }
                                    className={`w-full text-left rounded-lg p-3 border transition-colors cursor-pointer disabled:opacity-60 ${
                                      isSelected
                                        ? "bg-slate-50 border-slate-900"
                                        : "bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/70"
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 truncate">
                                        <FileText
                                          className="w-3.5 h-3.5 text-[#E5432A] shrink-0"
                                          aria-hidden="true"
                                        />
                                        <span className="truncate">
                                          {run.input.product}
                                        </span>
                                      </span>
                                      <span className="text-[11px] text-slate-500 whitespace-nowrap shrink-0 tabular-nums">
                                        {run.summary
                                          ? `${run.summary.verified}/${run.summary.totalClaims} ver`
                                          : run.status}
                                      </span>
                                    </div>
                                    <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                                      <span className="truncate">
                                        {run.input.originCountry} →{" "}
                                        {run.input.targetMarket}
                                      </span>
                                      <span className="inline-flex items-center gap-1 shrink-0 tabular-nums">
                                        <Clock
                                          className="w-3 h-3"
                                          aria-hidden="true"
                                        />
                                        {new Date(
                                          run.createdAt
                                        ).toLocaleDateString()}
                                      </span>
                                    </div>
                                  </button>
                                </motion.li>
                              );
                            })}
                          </ul>
                        )}
                      </section>
                    </ScrollReveal>

                    <ScrollReveal delay={0.05}>
                      <AgentTracePanel traces={traces} isRunning={isRunning} />
                    </ScrollReveal>
                  </aside>

                  <div
                    id="workspace"
                    className="lg:col-span-8 space-y-6 print:w-full"
                  >
                    <div className="no-print flex flex-wrap items-center justify-between gap-4">
                      <div
                        role="tablist"
                        aria-label="Analysis workspace views"
                        className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200/80"
                      >
                        {WORKSPACE_TABS.map((tab) => {
                          const isActive = activeTab === tab.id;
                          return (
                            <button
                              key={tab.id}
                              type="button"
                              role="tab"
                              aria-selected={isActive}
                              onClick={() => setActiveTab(tab.id)}
                              className={`relative px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                isActive
                                  ? "text-slate-900"
                                  : "text-slate-600 hover:text-slate-900"
                              }`}
                            >
                              {isActive && (
                                <motion.span
                                  layoutId="workspace-tab-indicator"
                                  transition={{
                                    type: "spring",
                                    stiffness: 420,
                                    damping: 34,
                                  }}
                                  className="absolute inset-0 rounded-md bg-white shadow-xs border border-slate-200/70"
                                  aria-hidden="true"
                                />
                              )}
                              <span className="relative z-10">{tab.label}</span>
                            </button>
                          );
                        })}
                      </div>

                      {report && (
                        <div className="text-xs text-slate-500 tabular-nums">
                          Run {report.runId.slice(0, 12)} · {report.status}
                        </div>
                      )}
                    </div>

                    <AnimatePresence mode="wait" initial={false}>
                      <motion.div
                        key={activeTab}
                        initial={prefersReduced ? false : { opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={prefersReduced ? undefined : { opacity: 0, y: -6 }}
                        transition={{
                          duration: 0.2,
                          ease: [0.16, 1, 0.3, 1],
                        }}
                      >
                        {activeTab === "findings" && (
                          <ResearchResultsView
                            report={report}
                            plan={plan}
                            traces={traces}
                            input={input}
                            isRunning={isRunning}
                            error={error}
                            rateLimitCountdown={rateLimitCountdown}
                            autoRetriedOnce={autoRetriedOnce}
                            onCancelCountdown={() =>
                              setRateLimitCountdown(null)
                            }
                            onRunAnalysis={() => void executeAnalysis(false)}
                          />
                        )}

                        {activeTab === "plan" && (
                          <ResearchPlanView
                            plan={plan}
                            input={input}
                            isRunning={isRunning}
                            error={error}
                            onRunPlan={() => void executeAnalysis(false)}
                          />
                        )}

                        {activeTab === "report" && (
                          <ReportSkeletonView report={report} input={input} />
                        )}

                        {activeTab === "json" && (
                          <SchemaInspectorView
                            report={report}
                            plan={plan}
                            traces={traces}
                          />
                        )}
                      </motion.div>
                    </AnimatePresence>
                  </div>
                </div>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
