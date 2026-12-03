import { useCallback, useEffect, useRef, useState } from "react";
import { Clock, FileSearch, FileText, Menu, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { AnalysisBriefForm } from "./components/AnalysisBriefForm";
import { DisplayControlsPopover } from "./components/DisplayControlsPopover";
import { EvalView } from "./components/EvalView";
import {
  InspectorDrawer,
  type InspectorTab,
} from "./components/InspectorDrawer";
import {
  ScrollProgressBar,
  ScrollReveal,
  usePrefersReducedMotion,
} from "./components/MotionPrimitives";
import { DestinationMarketBand } from "./components/DestinationMarketBand";
import { InteractiveGlobe3D } from "./components/InteractiveGlobe3D";
import { ResearchResultsView } from "./components/ResearchResultsView";
import { StarfieldOverlay } from "./components/StarfieldOverlay";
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

type RouteView = "workspace" | "eval";

const HOW_IT_WORKS_STEPS = [
  {
    num: "01",
    title: "Scope the trade corridor",
    description:
      "Every brief is broken into specific market, competitor, regulatory, and buyer questions tailored to your company size.",
  },
  {
    num: "02",
    title: "Search live web sources in parallel",
    description:
      "Four specialized research passes query trade portals, government customs sites, and commercial price sheets concurrently.",
  },
  {
    num: "03",
    title: "Fetch and verify every source page",
    description:
      "The server downloads each cited URL, verifies quotes and numbers deterministically, and drops claims the page does not support.",
  },
  {
    num: "04",
    title: "Assemble a strictly cited brief",
    description:
      "The final report cites only verified claim IDs, separates official portals from third-party media, and logs unanswered gaps.",
  },
];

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

  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("trace");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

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
    setMobileMenuOpen(false);
    const targetPath = nextRoute === "eval" ? "/eval" : "/";
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, "", targetPath);
    }
    window.scrollTo({ top: 0, behavior: prefersReduced ? "auto" : "smooth" });
  };

  const openInspector = (tab: InspectorTab = "trace") => {
    setInspectorTab(tab);
    setInspectorOpen(true);
    setMobileMenuOpen(false);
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
      navigateTo("workspace");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load saved run."
      );
    } finally {
      setLoadingRunId(null);
    }
  };

  const scrollToSection = (id: string) => {
    setMobileMenuOpen(false);
    if (route !== "workspace") {
      navigateTo("workspace");
    }
    window.setTimeout(() => {
      const el = document.getElementById(id);
      if (el) {
        el.scrollIntoView({
          behavior: prefersReduced ? "auto" : "smooth",
          block: "start",
        });
      }
    }, 60);
  };

  return (
    <div className="min-h-screen bg-[var(--canvas)] text-[var(--text)] flex flex-col">
      {/* Sticky full-bleed header (h-[72px]) */}
      <header className="no-print sticky top-0 z-30 h-[72px] bg-[var(--canvas)]/95 backdrop-blur-md border-b border-[var(--line)] relative">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-8 h-full flex items-center justify-between gap-4 sm:gap-8">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigateTo("workspace");
            }}
            className="text-xl font-extrabold tracking-tight text-[var(--text)] whitespace-nowrap shrink-0 flex items-center gap-2"
          >
            <span
              className="inline-block w-2.5 h-2.5 rounded-full bg-[var(--vermilion)]"
              aria-hidden="true"
            />
            <span>MarketLens</span>
          </a>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-semibold text-[var(--text-muted)]"
          >
            <button
              type="button"
              onClick={() => scrollToSection("workspace-section")}
              className={`group relative py-1 hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                route === "workspace" ? "text-[var(--text)]" : ""
              }`}
            >
              <span>Workspace</span>
              <span
                aria-hidden="true"
                className={`absolute bottom-0 left-0 h-[2px] w-full origin-left bg-[var(--vermilion)] transition-transform duration-200 ease-out ${
                  route === "workspace"
                    ? "scale-x-100"
                    : "scale-x-0 group-hover:scale-x-100"
                }`}
              />
            </button>

            <button
              type="button"
              onClick={() => scrollToSection("how-it-works")}
              className="group relative py-1 hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>How It Works</span>
              <span
                aria-hidden="true"
                className="absolute bottom-0 left-0 h-[2px] w-full origin-left scale-x-0 bg-[var(--vermilion)] transition-transform duration-200 ease-out group-hover:scale-x-100"
              />
            </button>

            <button
              type="button"
              onClick={() => navigateTo("eval")}
              className={`group relative py-1 hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                route === "eval" ? "text-[var(--text)]" : ""
              }`}
            >
              <span>Evaluation</span>
              <span
                aria-hidden="true"
                className={`absolute bottom-0 left-0 h-[2px] w-full origin-left bg-[var(--vermilion)] transition-transform duration-200 ease-out ${
                  route === "eval"
                    ? "scale-x-100"
                    : "scale-x-0 group-hover:scale-x-100"
                }`}
              />
            </button>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => openInspector("trace")}
              className="hidden sm:inline-flex ml-btn-secondary items-center gap-1.5 px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSearch className="w-4 h-4" aria-hidden="true" />
              <span>Inspect Verification &amp; JSON</span>
            </button>

            <DisplayControlsPopover />

            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-label="Toggle navigation menu"
              className="md:hidden ml-btn-secondary px-3 py-2 inline-flex items-center justify-center cursor-pointer"
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Menu className="w-5 h-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
        <ScrollProgressBar />
      </header>

      {/* Mobile navigation drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReduced ? undefined : { opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            className="no-print md:hidden border-b border-[var(--line)] bg-[var(--canvas)] px-4 py-4 space-y-2 z-20"
          >
            <button
              type="button"
              onClick={() => scrollToSection("workspace-section")}
              className="w-full text-left px-3 py-3 rounded-[12px] text-sm font-semibold text-[var(--text)] hover:bg-[var(--surface)] cursor-pointer"
            >
              Workspace
            </button>
            <button
              type="button"
              onClick={() => scrollToSection("how-it-works")}
              className="w-full text-left px-3 py-3 rounded-[12px] text-sm font-semibold text-[var(--text)] hover:bg-[var(--surface)] cursor-pointer"
            >
              How It Works
            </button>
            <button
              type="button"
              onClick={() => navigateTo("eval")}
              className="w-full text-left px-3 py-3 rounded-[12px] text-sm font-semibold text-[var(--text)] hover:bg-[var(--surface)] cursor-pointer"
            >
              Evaluation Suite
            </button>
            <button
              type="button"
              onClick={() => openInspector("trace")}
              className="w-full text-left px-3 py-3 rounded-[12px] text-sm font-semibold text-[var(--vermilion-deep)] hover:bg-[var(--surface)] cursor-pointer"
            >
              Inspect Verification &amp; JSON
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <main id="top" className="flex-1 w-full print:p-0">
        {route === "eval" ? (
          <div className="band-surface min-h-[70vh] relative overflow-hidden">
            <StarfieldOverlay density="sparse" seed={53} />
            <div className="relative z-10 max-w-[1360px] mx-auto px-4 sm:px-8 py-8 sm:py-12">
              <EvalView
                onOpenRun={(runId) => void handleOpenSavedRun(runId)}
                onBackToWorkspace={() => navigateTo("workspace")}
              />
            </div>
          </div>
        ) : (
          <>
            {/* Alternating Editorial Hero Band (band-canvas) */}
            <section className="no-print band-canvas border-b border-[var(--line)] relative overflow-hidden">
              <StarfieldOverlay density="hero" seed={11} className="z-[4]" />
              <div className="pointer-events-auto absolute inset-y-0 right-0 w-full md:w-[62%] lg:w-[54%] opacity-35 md:opacity-100 z-[2]">
                <InteractiveGlobe3D
                  originCountry={input.originCountry}
                  targetMarket={input.targetMarket}
                  isRunning={isRunning}
                  surface="canvas"
                  cropOffsetX={-0.15}
                  cropOffsetY={0.42}
                  className="w-full h-full"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 w-28 sm:w-44 bg-gradient-to-r from-[var(--canvas)] to-transparent"
                />
              </div>

              <div className="relative z-10 pointer-events-none max-w-[1360px] mx-auto px-4 sm:px-8 py-12 sm:py-16">
                <div className="max-w-2xl space-y-4 pointer-events-auto">
                  <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-semibold text-[var(--text-muted)]">
                    <span className="text-[var(--vermilion-deep)]">
                      Export Market Intelligence
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>Cited Trade &amp; Compliance Briefs</span>
                  </div>

                  <h1 className="hero-title text-[var(--text)]">
                    Every export claim <span className="hl">checked</span>{" "}
                    against its source.
                  </h1>

                  <p className="text-base sm:text-lg text-[var(--text-muted)] leading-relaxed max-w-xl">
                    Get a source-checked export brief in ~60 seconds — demand,
                    competitors, import rules, and buyers, every claim audited
                    against the actual source page.
                  </p>
                </div>
              </div>
            </section>

            {/* Primary Exporter Workspace Band (band-surface) */}
            <section
              id="workspace-section"
              className="band-surface py-8 sm:py-12 print:bg-white print:p-0 scroll-mt-20 relative overflow-hidden"
            >
              <StarfieldOverlay density="sparse" seed={23} />
              <div className="relative z-10 max-w-[1360px] mx-auto px-4 sm:px-8 print:p-0">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start print:block">
                  <aside className="no-print lg:col-span-4 space-y-6">
                    <AnalysisBriefForm
                      value={input}
                      onChange={setInput}
                      onSubmit={() => void executeAnalysis(false)}
                      isRunning={isRunning}
                    />

                    {/* Compact Saved Runs Panel */}
                    <ScrollReveal>
                      <section
                        className="ml-surface p-6"
                        aria-labelledby="past-runs-heading"
                      >
                        <div className="flex items-baseline justify-between gap-4 pb-3 border-b border-[var(--line)]">
                          <div>
                            <h2
                              id="past-runs-heading"
                              className="text-base font-extrabold text-[var(--text)] tracking-tight"
                            >
                              Saved Runs
                            </h2>
                            <p className="text-xs text-[var(--text-muted)] mt-0.5">
                              Open completed briefs instantly
                            </p>
                          </div>
                          <span className="text-xs font-semibold text-[var(--text-muted)] tabular-nums whitespace-nowrap shrink-0">
                            {pastRuns.length} saved
                          </span>
                        </div>

                        {pastRuns.length === 0 ? (
                          <div className="mt-4 rounded-[var(--radius-s)] bg-[var(--surface)] border border-[var(--line)] py-6 px-4 text-center text-xs text-[var(--text-muted)]">
                            Completed export briefs will appear here
                            automatically.
                          </div>
                        ) : (
                          <ul className="mt-3 space-y-2.5 max-h-72 overflow-y-auto pr-1">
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
                                    className={`w-full text-left rounded-[var(--radius-s)] p-3.5 border transition-colors cursor-pointer disabled:opacity-60 ${
                                      isSelected
                                        ? "bg-[var(--surface)] border-[var(--vermilion)]"
                                        : "bg-[var(--surface-elevated)] border-[var(--line)] hover:border-[var(--line-strong)]"
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--text)] truncate">
                                        <FileText
                                          className="w-4 h-4 text-[var(--vermilion)] shrink-0"
                                          aria-hidden="true"
                                        />
                                        <span className="truncate">
                                          {run.input.product}
                                        </span>
                                      </span>
                                      <span className="text-xs font-semibold text-[var(--text-muted)] whitespace-nowrap shrink-0 tabular-nums">
                                        {run.summary
                                          ? `${run.summary.verified}/${run.summary.totalClaims} ver`
                                          : run.status}
                                      </span>
                                    </div>
                                    <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                                      <span className="truncate">
                                        {run.input.originCountry} →{" "}
                                        {run.input.targetMarket}
                                      </span>
                                      <span className="inline-flex items-center gap-1 shrink-0 tabular-nums">
                                        <Clock
                                          className="w-3.5 h-3.5"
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
                  </aside>

                  <div id="workspace" className="lg:col-span-8 print:w-full">
                    <ResearchResultsView
                      report={report}
                      plan={plan}
                      traces={traces}
                      input={input}
                      isRunning={isRunning}
                      error={error}
                      rateLimitCountdown={rateLimitCountdown}
                      autoRetriedOnce={autoRetriedOnce}
                      onCancelCountdown={() => setRateLimitCountdown(null)}
                      onRunAnalysis={() => void executeAnalysis(false)}
                      onOpenInspector={openInspector}
                    />
                  </div>
                </div>
              </div>
            </section>

            {/* Dark Editorial Contrast Band: How MarketLens checks every claim */}
            <section
              id="how-it-works"
              className="no-print band-ink py-16 sm:py-24 scroll-mt-20 relative overflow-hidden"
            >
              <StarfieldOverlay
                tone="dark"
                density="editorial"
                seed={37}
                className="z-[4]"
              />
              <div className="pointer-events-auto absolute top-0 right-0 w-full md:w-[66%] lg:w-[58%] h-[420px] sm:h-[520px] opacity-30 md:opacity-95 z-[2]">
                <InteractiveGlobe3D
                  originCountry={input.originCountry}
                  targetMarket={input.targetMarket}
                  isRunning={isRunning}
                  surface="ink"
                  cropOffsetX={-0.18}
                  cropOffsetY={0.36}
                  className="w-full h-full"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 w-28 sm:w-48 bg-gradient-to-r from-[#121218] to-transparent"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#121218] to-transparent"
                />
              </div>

              <div className="relative z-10 pointer-events-none max-w-[1360px] mx-auto px-4 sm:px-8 space-y-12">
                <ScrollReveal>
                  <div className="max-w-xl space-y-3 pointer-events-auto">
                    <span
                      className="text-xs sm:text-sm font-bold tracking-wide"
                      style={{ color: "var(--highlight)" }}
                    >
                      How MarketLens checks every claim
                    </span>
                    <h2 className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight text-balance">
                      Built to eliminate unverified trade statistics
                    </h2>
                    <p className="text-sm sm:text-base text-[#A1A1B0] leading-relaxed">
                      Small exporters cannot afford customs holds or pricing
                      errors caused by fabricated AI summaries. Every claim goes
                      through a deterministic page audit before it enters your
                      report.
                    </p>
                  </div>
                </ScrollReveal>

                <div className="pointer-events-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  {HOW_IT_WORKS_STEPS.map((step, idx) => (
                    <ScrollReveal key={step.num} delay={idx * 0.05}>
                      <div className="ml-ink-card h-full rounded-[var(--radius-m)] border border-[#2C2C3A] p-6 space-y-3">
                        <span
                          className="text-xs font-extrabold tabular-nums"
                          style={{ color: "var(--highlight)" }}
                        >
                          Step {step.num}
                        </span>
                        <h3 className="text-lg font-extrabold text-white">
                          {step.title}
                        </h3>
                        <p className="text-sm text-[#A1A1B0] leading-relaxed">
                          {step.description}
                        </p>
                      </div>
                    </ScrollReveal>
                  ))}
                </div>
              </div>
            </section>

            {/* Full-Bleed Destination Market Entry Band (cerulean horizon + rising city skyline) */}
            <DestinationMarketBand
              input={input}
              onScopeMarket={() => scrollToSection("workspace-section")}
              onOpenEval={() => navigateTo("eval")}
            />
          </>
        )}
      </main>

      {/* Grounded Editorial Footer */}
      <footer className="no-print band-canvas border-t border-[var(--line)] py-10 relative overflow-hidden">
        <StarfieldOverlay density="minimal" seed={71} />
        <div className="relative z-10 max-w-[1360px] mx-auto px-4 sm:px-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div className="space-y-1.5">
            <div className="text-base font-extrabold text-[var(--text)] flex items-center gap-2">
              <span
                className="inline-block w-2 h-2 rounded-full bg-[var(--vermilion)]"
                aria-hidden="true"
              />
              <span>MarketLens</span>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-muted)]">
              Import requirements should be confirmed with the official
              authority before shipping.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-sm font-semibold text-[var(--text-muted)]">
            <button
              type="button"
              onClick={() => scrollToSection("workspace-section")}
              className="hover:text-[var(--text)] transition-colors cursor-pointer"
            >
              Workspace
            </button>
            <button
              type="button"
              onClick={() => scrollToSection("how-it-works")}
              className="hover:text-[var(--text)] transition-colors cursor-pointer"
            >
              How It Works
            </button>
            <button
              type="button"
              onClick={() => navigateTo("eval")}
              className="hover:text-[var(--text)] transition-colors cursor-pointer"
            >
              Evaluation
            </button>
            <button
              type="button"
              onClick={() => openInspector("json")}
              className="hover:text-[var(--text)] transition-colors cursor-pointer"
            >
              Inspect Verification &amp; JSON
            </button>
          </div>
        </div>
      </footer>

      {/* Secondary Slide-Over Drawer for Pipeline Trace, Plan & Raw JSON */}
      <InspectorDrawer
        open={inspectorOpen}
        initialTab={inspectorTab}
        onClose={() => setInspectorOpen(false)}
        traces={traces}
        isRunning={isRunning}
        plan={plan}
        report={report}
        input={input}
        error={error}
        onRunPlan={() => void executeAnalysis(false)}
      />
    </div>
  );
}
