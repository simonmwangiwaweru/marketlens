import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Loader2,
  RotateCw,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type { AgentTrace, TraceStatus } from "../types/marketlens";
import { usePrefersReducedMotion } from "./MotionPrimitives";

interface AgentTracePanelProps {
  traces: AgentTrace[];
  isRunning: boolean;
}

interface AgentGroup {
  agentName: string;
  label: string;
  events: AgentTrace[];
  latest: AgentTrace;
  totalDurationMs: number;
}

const STEP_LABELS: Record<string, string> = {
  InputCheckAgent: "Checking product & market eligibility",
  PlannerAgent: "Preparing research questions",
  DemandAgent: "Checking buyer demand",
  CompetitorAgent: "Checking competing suppliers",
  RequirementsAgent: "Checking import & customs rules",
  BuyerAgent: "Checking target buyers",
  VerifierAgent: "Checking every source page",
  ReportWriterAgent: "Writing your export brief",
};

function getFriendlyStepLabel(agentName: string): string {
  return STEP_LABELS[agentName] ?? "Research step";
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function getActiveStatusPhrase(agentName: string, status: TraceStatus): string {
  if (status === "completed") return "Done";
  if (status === "failed") return "Stopped";
  if (status === "queued") return "Waiting";
  if (status === "retrying") {
    return "Retrying";
  }

  switch (agentName) {
    case "InputCheckAgent":
      return "Checking brief";
    case "PlannerAgent":
      return "Preparing questions";
    case "DemandAgent":
      return "Checking demand";
    case "CompetitorAgent":
      return "Checking competitors";
    case "RequirementsAgent":
      return "Checking rules";
    case "BuyerAgent":
      return "Checking buyers";
    case "VerifierAgent":
      return "Auditing sources";
    case "ReportWriterAgent":
      return "Writing brief";
    default:
      return "Working";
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

  const colorStyle =
    status === "completed"
      ? { color: "var(--success)" }
      : status === "failed"
        ? { color: "var(--danger)" }
        : status === "retrying"
          ? { color: "var(--warning)" }
          : status === "running"
            ? { color: "var(--vermilion-deep)" }
            : { color: "var(--text-muted)" };

  return (
    <span
      style={colorStyle}
      className="relative inline-flex items-center text-xs font-semibold leading-4"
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
          className="w-4 h-4 shrink-0"
          style={{ color: "var(--success)" }}
          aria-hidden="true"
        />
      );
    case "running":
      return (
        <Loader2
          className="w-4 h-4 animate-spin shrink-0 text-[var(--vermilion)]"
          aria-hidden="true"
        />
      );
    case "retrying":
      return (
        <RotateCw
          className="w-4 h-4 animate-spin shrink-0"
          style={{ color: "var(--warning)" }}
          aria-hidden="true"
        />
      );
    case "failed":
      return (
        <AlertCircle
          className="w-4 h-4 shrink-0"
          style={{ color: "var(--danger)" }}
          aria-hidden="true"
        />
      );
    default:
      return (
        <Clock
          className="w-4 h-4 shrink-0 text-[var(--text-muted)]"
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

      for (const ev of events) {
        const dur =
          ev.durationMs !== null
            ? ev.durationMs
            : Math.max(0, now - new Date(ev.startTime).getTime());
        totalDurationMs += dur;
      }

      groups.push({
        agentName,
        label: getFriendlyStepLabel(agentName),
        events,
        latest,
        totalDurationMs,
      });
    }

    return groups;
  }, [traces, now]);

  return (
    <section
      id="trace"
      className="ml-surface p-6"
      aria-labelledby="trace-heading"
    >
      <div className="pb-3.5 border-b border-[var(--line)]">
        <h3
          id="trace-heading"
          className="text-base font-extrabold text-[var(--text)] tracking-tight"
        >
          Research Steps
        </h3>
        <p className="text-xs text-[var(--text-muted)] mt-0.5">
          Live progress showing how MarketLens checks your product, searches public trade pages, and audits every fact
        </p>
      </div>

      {groupedAgents.length === 0 ? (
        <div className="mt-4 rounded-[var(--radius-s)] bg-[var(--surface)] border border-[var(--line)] py-8 px-4 text-center">
          <p className="text-sm text-[var(--text)] font-semibold">
            No research run started yet.
          </p>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Enter your product and countries on the workspace, then run an analysis to watch each step live.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-[var(--line)] mt-1">
          {groupedAgents.map((group) => {
            const trace = group.latest;
            const isActive =
              trace.status === "running" || trace.status === "retrying";
            const isExpanded =
              expandedAgent === group.agentName || trace.status === "failed";
            const progressPct = getSliderProgress(trace, group.totalDurationMs);

            const fillColor =
              trace.status === "completed"
                ? "var(--success)"
                : trace.status === "failed"
                  ? "var(--danger)"
                  : trace.status === "retrying"
                    ? "var(--warning)"
                    : trace.status === "running"
                      ? "var(--vermilion)"
                      : "var(--line-strong)";

            return (
              <li
                key={group.agentName}
                className="py-4 first:pt-3.5 last:pb-1"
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
                    <span className="text-sm font-bold text-[var(--text)] group-hover:text-[var(--vermilion-deep)] truncate transition-colors">
                      {group.label}
                    </span>
                    {isExpanded ? (
                      <ChevronDown
                        className="w-4 h-4 text-[var(--text-muted)] shrink-0 transition-transform"
                        aria-hidden="true"
                      />
                    ) : (
                      <ChevronRight
                        className="w-4 h-4 text-[var(--text-muted)] shrink-0 transition-transform group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    )}
                  </button>

                  <div className="flex items-center gap-3 shrink-0">
                    <AgentStatusText
                      agentName={group.agentName}
                      status={trace.status}
                    />
                    <span className="text-xs font-semibold text-[var(--text-muted)] tabular-nums w-12 text-right">
                      {formatDuration(group.totalDurationMs)}
                    </span>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="mt-2.5 pl-6">
                  <div
                    className="h-1.5 w-full rounded-full bg-[var(--surface)] overflow-hidden"
                    aria-hidden="true"
                  >
                    <div
                      className="h-full rounded-full transition-all duration-300 ease-out"
                      style={{
                        width: `${progressPct}%`,
                        backgroundColor: fillColor,
                      }}
                    />
                  </div>
                </div>

                {!isExpanded && isActive && trace.outputSummary && (
                  <p className="mt-1.5 pl-6 text-xs text-[var(--text-muted)] truncate">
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
                      <div className="mt-3 ml-6 rounded-[var(--radius-s)] bg-[var(--surface)] border border-[var(--line)] p-3.5 space-y-2.5 text-xs sm:text-sm">
                        {group.events.map((ev) => (
                          <div key={ev.id} className="space-y-1.5">
                            <div>
                              <span className="font-bold text-[var(--text)]">
                                Checked:{" "}
                              </span>
                              <span className="text-[var(--text-muted)]">
                                {ev.inputSummary}
                              </span>
                            </div>
                            {ev.outputSummary && (
                              <div>
                                <span className="font-bold text-[var(--text)]">
                                  Result:{" "}
                                </span>
                                <span className="text-[var(--text-muted)]">
                                  {ev.outputSummary.replace(/\s*\[Fallback model:[^\]]+\]/gi, "")}
                                </span>
                              </div>
                            )}
                            {ev.error && (
                              <div
                                className="rounded-lg px-3 py-2 text-xs font-medium"
                                style={{
                                  color: "var(--danger)",
                                  backgroundColor: "var(--danger-bg)",
                                  border: "1px solid var(--danger-border)",
                                }}
                              >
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
