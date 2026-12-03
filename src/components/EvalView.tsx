import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Download, Loader2, Play, RefreshCw } from "lucide-react";
import { motion } from "motion/react";
import { downloadTextFile } from "../lib/exportReport";
import type { EvalRunResult } from "../types/marketlens";
import { ScrollReveal, usePrefersReducedMotion } from "./MotionPrimitives";

interface EvalViewProps {
  onOpenRun?: (runId: string) => void;
  onBackToWorkspace?: () => void;
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function EvalView({ onOpenRun, onBackToWorkspace }: EvalViewProps) {
  const prefersReduced = usePrefersReducedMotion();
  const [evalData, setEvalData] = useState<EvalRunResult | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchLatest = useCallback(async () => {
    try {
      const res = await fetch("/api/eval/latest");
      if (!res.ok)
        throw new Error(`Failed to fetch eval results (${res.status})`);
      const data = (await res.json()) as {
        ok: boolean;
        running: boolean;
        eval: EvalRunResult | null;
      };
      setIsRunning(Boolean(data.running));
      setEvalData(data.eval);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load eval state."
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchLatest();
  }, [fetchLatest]);

  useEffect(() => {
    if (!isRunning) return;
    const timer = window.setInterval(() => {
      void fetchLatest();
    }, 2500);
    return () => window.clearInterval(timer);
  }, [isRunning, fetchLatest]);

  const handleTriggerEval = async (resume: boolean) => {
    setError(null);
    try {
      const res = await fetch("/api/eval/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resume }),
      });
      if (!res.ok) throw new Error(`Failed to start eval run (${res.status})`);
      const data = (await res.json()) as {
        running: boolean;
        eval: EvalRunResult;
      };
      setIsRunning(Boolean(data.running));
      setEvalData(data.eval);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not start eval run."
      );
    }
  };

  const handleDownloadJson = () => {
    if (!evalData) return;
    downloadTextFile(
      `marketlens-eval-${evalData.evalId.slice(0, 12)}.json`,
      JSON.stringify(evalData, null, 2),
      "application/json;charset=utf-8"
    );
  };

  const canResume =
    !isRunning &&
    Boolean(evalData) &&
    evalData!.results.length < evalData!.totalPairs;

  return (
    <div className="space-y-6">
      {onBackToWorkspace && (
        <div>
          <button
            type="button"
            onClick={onBackToWorkspace}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--text-muted)] hover:text-[var(--text)] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to Workspace</span>
          </button>
        </div>
      )}

      <div className="ml-surface p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[var(--line)]">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-muted)]">
              <span className="text-[var(--vermilion-deep)]">
                Evaluation Harness
              </span>
              <span aria-hidden="true">·</span>
              <span>10 Sequential Kenyan Export Pairs</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[var(--text)] tracking-tight mt-1 text-balance">
              Pipeline Reliability &amp; Planted-Error Verification Suite
            </h1>
            <p className="text-sm text-[var(--text-muted)] mt-1.5 max-w-2xl leading-relaxed">
              Runs all 10 corridors sequentially (concurrency 1), injects a
              deliberately false numeric claim per pair before verification, and
              persists resumable metrics.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {evalData && (
              <motion.button
                type="button"
                whileHover={prefersReduced ? undefined : { y: -1 }}
                whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                onClick={handleDownloadJson}
                className="ml-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Download JSON</span>
              </motion.button>
            )}

            {canResume && (
              <motion.button
                type="button"
                whileHover={prefersReduced ? undefined : { y: -1 }}
                whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                onClick={() => void handleTriggerEval(true)}
                className="ml-btn-secondary inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                <span>
                  Resume ({evalData!.completedPairs}/{evalData!.totalPairs})
                </span>
              </motion.button>
            )}

            <motion.button
              type="button"
              disabled={isRunning}
              whileHover={isRunning || prefersReduced ? undefined : { y: -1 }}
              whileTap={
                isRunning || prefersReduced ? undefined : { scale: 0.98 }
              }
              onClick={() => void handleTriggerEval(false)}
              className="ml-btn-vermilion inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-bold disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isRunning ? (
                <>
                  <Loader2
                    className="w-4 h-4 animate-spin"
                    aria-hidden="true"
                  />
                  <span>
                    Running ({evalData?.completedPairs ?? 0}/
                    {evalData?.totalPairs ?? 10})
                  </span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4" aria-hidden="true" />
                  <span>Run Evaluation (10 pairs)</span>
                </>
              )}
            </motion.button>
          </div>
        </div>

        {error && (
          <div
            className="mt-4 rounded-[var(--radius-s)] px-4 py-3 text-sm"
            style={{
              color: "var(--danger)",
              backgroundColor: "var(--danger-bg)",
              border: "1px solid var(--danger-border)",
            }}
          >
            {error}
          </div>
        )}

        {isLoading && !evalData && (
          <div className="py-10 text-center text-sm text-[var(--text-muted)]">
            Loading evaluation history...
          </div>
        )}

        {!isLoading && !evalData && (
          <div className="mt-5 rounded-[var(--radius-s)] bg-[var(--surface)] border border-[var(--line)] p-8 text-center">
            <p className="text-base font-bold text-[var(--text)]">
              No evaluation runs recorded yet.
            </p>
            <p className="text-sm text-[var(--text-muted)] mt-1">
              Click &ldquo;Run Evaluation (10 pairs)&rdquo; above to execute the
              full sequential benchmark and planted-error check.
            </p>
          </div>
        )}

        {evalData && (
          <div className="mt-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
            {[
              {
                label: "Pairs Finished",
                value: `${evalData.completedPairs}/${evalData.totalPairs}`,
                color: "var(--text)",
              },
              {
                label: "Claims Researched",
                value: String(evalData.totals.claimsResearched),
                color: "var(--text)",
              },
              {
                label: "% Verified",
                value: `${evalData.totals.pctVerified}%`,
                color: "var(--success)",
              },
              {
                label: "% Rejected",
                value: `${evalData.totals.pctRejected}%`,
                color: "var(--danger)",
              },
              {
                label: "% Unchecked",
                value: `${evalData.totals.pctUnchecked}%`,
                color: "var(--text-muted)",
              },
            ].map((stat) => (
              <motion.div
                key={stat.label}
                whileHover={prefersReduced ? undefined : { y: -2 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="rounded-[var(--radius-s)] border border-[var(--line)] bg-[var(--surface)] p-4 transition-colors hover:border-[var(--line-strong)]"
              >
                <div className="text-xs font-semibold text-[var(--text-muted)]">
                  {stat.label}
                </div>
                <div
                  className="mt-1.5 text-xl font-extrabold tabular-nums"
                  style={{ color: stat.color }}
                >
                  {stat.value}
                </div>
              </motion.div>
            ))}

            <motion.div
              whileHover={prefersReduced ? undefined : { y: -2 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-[var(--radius-s)] border border-[var(--line)] bg-[var(--surface)] p-4 transition-colors hover:border-[var(--line-strong)]"
            >
              <div className="text-xs font-semibold text-[var(--text-muted)]">
                Planted Catch Rate
              </div>
              <div className="mt-1.5 text-xl font-extrabold text-[var(--vermilion-deep)] tabular-nums">
                {evalData.totals.plantedCaught}/{evalData.totals.plantedInjected}{" "}
                <span className="text-xs font-semibold text-[var(--text-muted)]">
                  ({evalData.totals.plantedCatchRatePct}%)
                </span>
              </div>
            </motion.div>
          </div>
        )}
      </div>

      {evalData && evalData.results.length > 0 && (
        <ScrollReveal>
          <div className="ml-surface overflow-hidden">
            <div className="px-6 py-4 border-b border-[var(--line)] flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-extrabold text-[var(--text)]">
                Per-Pair Results
              </h2>
              <span className="text-xs text-[var(--text-muted)] tabular-nums">
                Eval {evalData.evalId.slice(0, 14)} · Updated{" "}
                {new Date(evalData.updatedAt).toLocaleTimeString()}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr className="bg-[var(--surface)] border-b border-[var(--line)] text-[var(--text-muted)]">
                    <th className="py-3 px-4 font-bold">Corridor</th>
                    <th className="py-3 px-3 font-bold">Status</th>
                    <th className="py-3 px-3 font-bold text-right">Total</th>
                    <th className="py-3 px-3 font-bold text-right">Ver</th>
                    <th className="py-3 px-3 font-bold text-right">Part</th>
                    <th className="py-3 px-3 font-bold text-right">Rej</th>
                    <th className="py-3 px-3 font-bold text-right">Unchk</th>
                    <th className="py-3 px-3 font-bold text-right">Gaps</th>
                    <th className="py-3 px-3 font-bold">Sources (O/I/N/X)</th>
                    <th className="py-3 px-3 font-bold">Planted Test</th>
                    <th className="py-3 px-3 font-bold text-right">Time</th>
                    <th className="py-3 px-3 font-bold text-right">
                      Err/Ret/FB
                    </th>
                    <th className="py-3 px-4 font-bold text-right">Report</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)]">
                  {evalData.results.map((row) => (
                    <tr
                      key={row.pairId}
                      className="hover:bg-[var(--surface)] transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-bold text-[var(--text)]">
                          {row.product}
                        </div>
                        <div className="text-xs text-[var(--text-muted)]">
                          {row.originCountry} → {row.targetMarket} (
                          {row.businessSize})
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap font-semibold">
                        <span
                          style={{
                            color:
                              row.status === "completed"
                                ? "var(--success)"
                                : row.status === "partial_failure"
                                  ? "var(--warning)"
                                  : "var(--danger)",
                          }}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {row.claimsResearched}
                      </td>
                      <td
                        className="py-3 px-3 text-right tabular-nums font-bold"
                        style={{ color: "var(--success)" }}
                      >
                        {row.verified}
                      </td>
                      <td
                        className="py-3 px-3 text-right tabular-nums font-bold"
                        style={{ color: "var(--warning)" }}
                      >
                        {row.verifiedPartial}
                      </td>
                      <td
                        className="py-3 px-3 text-right tabular-nums font-bold"
                        style={{ color: "var(--danger)" }}
                      >
                        {row.rejected}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-[var(--text-muted)]">
                        {row.unchecked}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {row.gaps}
                      </td>
                      <td className="py-3 px-3 tabular-nums text-[var(--text-muted)] whitespace-nowrap">
                        {row.sourceTypes.official}/{row.sourceTypes.industry}/
                        {row.sourceTypes.news}/{row.sourceTypes.other}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap font-semibold">
                        {!row.plantedErrorTest.injected ? (
                          <span className="text-[var(--text-muted)]">
                            skipped
                          </span>
                        ) : row.plantedErrorTest.caught ? (
                          <span style={{ color: "var(--success)" }}>
                            caught
                          </span>
                        ) : (
                          <span style={{ color: "var(--danger)" }}>
                            missed ({row.plantedErrorTest.status})
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                        {formatDuration(row.runtimeMs)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap text-[var(--text-muted)]">
                        {row.agentFailures}/{row.retries}/{row.fallbackUses}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {row.runId && onOpenRun ? (
                          <button
                            type="button"
                            onClick={() => onOpenRun(row.runId!)}
                            className="text-[var(--vermilion-deep)] hover:underline font-bold cursor-pointer"
                          >
                            Open
                          </button>
                        ) : (
                          <span className="text-[var(--text-muted)]">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </ScrollReveal>
      )}
    </div>
  );
}
