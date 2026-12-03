import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Download,
  Loader2,
  RotateCw,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { downloadTextFile } from "../lib/exportReport";
import type { AgentTrace, TraceStatus } from "../types/marketlens";
import { usePrefersReducedMotion } from "./MotionPrimitives";

interface AgentTracePanelProps {
  traces: AgentTrace[];
  isRunning: boolean;
}

interface AgentGroup {
  agentName: string;
  events: AgentTrace[];
  latest: AgentTrace;
  totalDurationMs: number;
  totalTokens: number;
  retries: number;
  fallbackUsed: boolean;
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

function getActiveStatusPhrase(agentName: string, status: TraceStatus): string {
  if (status === "completed") return "Done";
  if (status === "failed") return "Failed";
  if (status === "queued") return "Queued";
  if (status === "retrying") {
    switch (agentName) {
      case "PlannerAgent":
        return "Retrying planner";
      case "DemandAgent":
        return "Retrying demand";
      case "CompetitorAgent":
        return "Retrying competitors";
      case "RequirementsAgent":
        return "Retrying requirements";
      case "BuyerAgent":
        return "Retrying buyers";
      case "VerifierAgent":
        return "Retrying verifier";
      case "ReportWriterAgent":
        return "Retrying writer";
      default:
        return "Retrying step";
    }
  }

  switch (agentName) {
    case "PlannerAgent":
      return "Planning research";
    case "DemandAgent":
      return "Researching demand";
    case "CompetitorAgent":
      return "Researching competitors";
    case "RequirementsAgent":
      return "Researching requirements";
    case "BuyerAgent":
      return "Researching buyers";
    case "VerifierAgent":
      return "Verifying claims";
    case "ReportWriterAgent":
      return "Assembling report";
    default:
      return "Running step";
  }
}

function AgentStatusText({
  agentName,
  status,
}: {
  agentName: string;
  status: TraceStatus;
}) {
  const prefersReduced = usePrefersReducedMotion();
  const basePhrase = getActiveStatusPhrase(agentName, status);
  const isActive = status === "running" || status === "retrying";
  const isFinished = status === "completed" || status === "failed";

  const [typedCount, setTypedCount] = useState(basePhrase.length);
  const [dotCount, setDotCount] = useState(3);
  const [fadingIn, setFadingIn] = useState(false);
  const prevPhraseRef = useRef(basePhrase);

  useEffect(() => {
    if (prefersReduced) {
      setTypedCount(basePhrase.length);
      setDotCount(3);
      setFadingIn(false);
      prevPhraseRef.current = basePhrase;
      return;
    }

    if (prevPhraseRef.current !== basePhrase) {
      prevPhraseRef.current = basePhrase;
      if (isFinished) {
        setTypedCount(basePhrase.length);
        setFadingIn(true);
        const t = window.setTimeout(() => setFadingIn(false), 180);
        return () => window.clearTimeout(t);
      }

      if (isActive) {
        setTypedCount(0);
        const start = performance.now();
        const duration = 220;
        let rafId = 0;

        const step = (now: number) => {
          const p = Math.min(1, (now - start) / duration);
          setTypedCount(Math.max(1, Math.round(p * basePhrase.length)));
          if (p < 1) {
            rafId = window.requestAnimationFrame(step);
          }
        };
        rafId = window.requestAnimationFrame(step);
        return () => window.cancelAnimationFrame(rafId);
      }
    }

    setTypedCount(basePhrase.length);
    return undefined;
  }, [basePhrase, isActive, isFinished, prefersReduced]);

  useEffect(() => {
    if (!isActive || prefersReduced) {
      setDotCount(3);
      return;
    }
    setDotCount(1);
    const id = window.setInterval(() => {
      setDotCount((prev) => (prev % 3) + 1);
    }, 360);
    return () => window.clearInterval(id);
  }, [isActive, prefersReduced]);

  const fullAccessibilityText = isActive ? `${basePhrase}...` : basePhrase;
  const visibleSlice = basePhrase.slice(0, typedCount);
  const dots = isActive ? ".".repeat(dotCount) : "";

  const toneClass =
    status === "completed"
      ? "text-emerald-700"
      : status === "failed"
        ? "text-red-700"
        : status === "retrying"
          ? "text-amber-700"
          : status === "running"
            ? "text-[#E5432A]"
            : "text-slate-500";

  return (
    <span
      className={`relative inline-flex items-center text-[11px] font-medium leading-4 ${toneClass}`}
    >
      <span className="sr-only">{fullAccessibilityText}</span>
      <span
        aria-hidden="true"
        className="opacity-0 select-none pointer-events-none whitespace-nowrap"
      >
        {fullAccessibilityText}
      </span>
      <span
        aria-hidden="true"
        className={`absolute left-0 top-0 whitespace-nowrap transition-opacity duration-180 ease-out ${
          fadingIn ? "opacity-0" : "opacity-100"
        }`}
      >
        {visibleSlice}
        {dots}
      </span>
    </span>
  );
}

function getSliderProgress(trace: AgentTrace, elapsedMs: number): number {
  if (trace.status === "completed" || trace.status === "failed") return 100;
  if (trace.status === "queued") return 8;
  if (trace.agentName === "VerifierAgent" && trace.outputSummary) {
    const match = trace.outputSummary.match(/Checked\s+(\d+)\s*\/\s*(\d+)/i);
    if (match) {
      const done = Number(match[1]);
      const total = Math.max(1, Number(match[2]));
      return Math.min(95, Math.max(14, Math.round((done / total) * 85) + 10));
    }
  }
  if (trace.status === "retrying") {
    return 44;
  }
  return Math.min(86, Math.max(24, 24 + Math.round(elapsedMs / 420)));
}

function StatusIcon({ status }: { status: TraceStatus }) {
  switch (status) {
    case "completed":
      return (
        <CheckCircle2
          className="w-4 h-4 text-emerald-600 shrink-0"
          aria-hidden="true"
        />
      );
    case "running":
      return (
        <Loader2
          className="w-4 h-4 text-[#E5432A] animate-spin shrink-0"
          aria-hidden="true"
        />
      );
    case "retrying":
      return (
        <RotateCw
          className="w-4 h-4 text-amber-600 animate-spin shrink-0"
          aria-hidden="true"
        />
      );
    case "failed":
      return (
        <AlertCircle
          className="w-4 h-4 text-red-600 shrink-0"
          aria-hidden="true"
        />
      );
    default:
      return (
        <Clock
          className="w-4 h-4 text-slate-400 shrink-0"
          aria-hidden="true"
        />
      );
  }
}

export function AgentTracePanel({ traces, isRunning }: AgentTracePanelProps) {
  const prefersReduced = usePrefersReducedMotion();
  const [now, setNow] = useState(() => Date.now());
  const [expandedAgent, setExpandedAgent] = useState<string | null>(null);

  const hasActiveTrace =
    isRunning ||
    traces.some((t) => t.status === "running" || t.status === "retrying");

  useEffect(() => {
    if (!hasActiveTrace) return;
    setNow(Date.now());
    const interval = window.setInterval(() => {
      setNow(Date.now());
    }, 100);
    return () => window.clearInterval(interval);
  }, [hasActiveTrace]);

  const groupedAgents = useMemo<AgentGroup[]>(() => {
    const map = new Map<string, AgentTrace[]>();
    for (const t of traces) {
      const list = map.get(t.agentName);
      if (list) {
        list.push(t);
      } else {
        map.set(t.agentName, [t]);
      }
    }

    const groups: AgentGroup[] = [];
    for (const [agentName, events] of map.entries()) {
      const latest = events[events.length - 1];
      let totalDurationMs = 0;
      let totalTokens = 0;
      let retries = 0;
      let fallbackUsed = false;

      for (const ev of events) {
        const dur =
          ev.durationMs !== null
            ? ev.durationMs
            : Math.max(0, now - new Date(ev.startTime).getTime());
        totalDurationMs += dur;
        totalTokens += ev.tokens?.totalTokens ?? 0;
        retries += Math.max(0, ev.attempt - 1);
        if (ev.status === "retrying" && ev.attempt === 1) {
          retries += 1;
        }
        if (
          ev.fallbackUsed ||
          Boolean(ev.outputSummary?.includes("Fallback model"))
        ) {
          fallbackUsed = true;
        }
      }

      groups.push({
        agentName,
        events,
        latest,
        totalDurationMs,
        totalTokens,
        retries,
        fallbackUsed,
      });
    }

    return groups;
  }, [traces, now]);

  const handleExportTrace = () => {
    if (traces.length === 0) return;
    const runId = traces[0]?.runId ?? "trace";
    downloadTextFile(
      `marketlens-trace-${runId.slice(0, 14)}.json`,
      JSON.stringify(
        { runId, exportedAt: new Date().toISOString(), traces },
        null,
        2
      ),
      "application/json;charset=utf-8"
    );
  };

  return (
    <section
      id="trace"
      className="ml-surface rounded-xl p-5 sm:p-6"
      aria-labelledby="trace-heading"
    >
      <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-slate-200">
        <div>
          <h2
            id="trace-heading"
            className="text-base font-semibold text-slate-900 tracking-tight"
          >
            Agent Timeline
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Grouped by agent · duration, tokens, and retries
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {traces.length > 0 && (
            <motion.button
              type="button"
              onClick={handleExportTrace}
              whileHover={prefersReduced ? undefined : { y: -1 }}
              whileTap={prefersReduced ? undefined : { scale: 0.97 }}
              className="ml-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3 h-3" aria-hidden="true" />
              <span>Export trace (JSON)</span>
            </motion.button>
          )}
        </div>
      </div>

      {groupedAgents.length === 0 ? (
        <div className="mt-4 rounded-lg bg-slate-50 border border-slate-200/80 py-7 px-4 text-center">
          <p className="text-sm text-slate-700 font-medium">
            No execution trace yet.
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Run the export brief above to trace each agent live.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-slate-100 mt-1">
          {groupedAgents.map((group) => {
            const trace = group.latest;
            const isActive =
              trace.status === "running" || trace.status === "retrying";
            const isExpanded =
              expandedAgent === group.agentName || trace.status === "failed";
            const progressPct = getSliderProgress(trace, group.totalDurationMs);

            const fillColor =
              trace.status === "completed"
                ? "bg-emerald-600"
                : trace.status === "failed"
                  ? "bg-red-600"
                  : trace.status === "retrying"
                    ? "bg-amber-500"
                    : trace.status === "running"
                      ? "bg-[#E5432A]"
                      : "bg-slate-300";

            return (
              <li
                key={group.agentName}
                className="py-3.5 first:pt-3.5 last:pb-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedAgent(isExpanded ? null : group.agentName)
                    }
                    className="flex items-center gap-2 text-left min-w-0 cursor-pointer group"
                    aria-expanded={isExpanded}
                  >
                    <StatusIcon status={trace.status} />
                    <span className="text-sm font-medium text-slate-900 group-hover:text-[#E5432A] truncate transition-colors">
                      {group.agentName}
                    </span>
                    {isExpanded ? (
                      <ChevronDown
                        className="w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform"
                        aria-hidden="true"
                      />
                    ) : (
                      <ChevronRight
                        className="w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    )}
                  </button>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <AgentStatusText
                      agentName={group.agentName}
                      status={trace.status}
                    />
                    <span className="text-xs text-slate-500 tabular-nums w-14 text-right">
                      {formatDuration(group.totalDurationMs)}
                    </span>
                  </div>
                </div>

                {/* Clean hairline progress bar */}
                <div className="mt-2.5 pl-6">
                  <div
                    className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden"
                    aria-hidden="true"
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-300 ease-out ${fillColor}`}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>

                <div className="mt-2 pl-6 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                  {trace.model && (
                    <>
                      <span className="text-slate-700 font-medium">
                        {trace.model}
                      </span>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
                  <span className="tabular-nums">
                    {group.retries} {group.retries === 1 ? "retry" : "retries"}
                  </span>
                  {group.totalTokens > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {group.totalTokens.toLocaleString()} tok
                      </span>
                    </>
                  )}
                  {group.fallbackUsed && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-amber-700 font-medium">
                        fallback used
                      </span>
                    </>
                  )}
                </div>

                {!isExpanded && isActive && trace.outputSummary && (
                  <p className="mt-1.5 pl-6 text-xs text-slate-600 truncate">
                    {trace.outputSummary}
                  </p>
                )}

                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <motion.div
                      initial={
                        prefersReduced ? false : { opacity: 0, height: 0 }
                      }
                      animate={{ opacity: 1, height: "auto" }}
                      exit={
                        prefersReduced ? undefined : { opacity: 0, height: 0 }
                      }
                      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="mt-2.5 ml-6 rounded-lg bg-slate-50 border border-slate-200/80 p-3 space-y-2 text-xs">
                        {group.events.map((ev) => (
                          <div key={ev.id} className="space-y-1.5">
                            <div>
                              <span className="font-medium text-slate-700">
                                Input:{" "}
                              </span>
                              <span className="text-slate-600">
                                {ev.inputSummary}
                              </span>
                            </div>
                            {ev.outputSummary && (
                              <div>
                                <span className="font-medium text-slate-700">
                                  Output:{" "}
                                </span>
                                <span className="text-slate-600">
                                  {ev.outputSummary}
                                </span>
                              </div>
                            )}
                            {ev.tokens && (
                              <div className="text-slate-500 tabular-nums">
                                Tokens: {ev.tokens.inputTokens.toLocaleString()}{" "}
                                in / {ev.tokens.outputTokens.toLocaleString()}{" "}
                                out
                              </div>
                            )}
                            {ev.error && (
                              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-red-800">
                                {ev.error}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
