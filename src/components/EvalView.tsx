import { useCallback, useEffect, useState } from "react";
import { Download, Loader2, Play, RefreshCw } from "lucide-react";
import { motion } from "motion/react";
import { downloadTextFile } from "../lib/exportReport";
import type { EvalRunResult } from "../types/marketlens";
import { ScrollReveal, usePrefersReducedMotion } from "./MotionPrimitives";

interface EvalViewProps {
  onOpenRun?: (runId: string) => void;
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function EvalView({ onOpenRun }: EvalViewProps) {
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
      <div className="ml-surface rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
              <span className="text-[#E5432A] font-semibold">
                Evaluation Harness
              </span>
              <span aria-hidden="true">·</span>
              <span>10 Sequential Kenyan Export Pairs</span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight mt-1 text-balance">
              Pipeline Reliability &amp; Planted-Error Verification Suite
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-1 max-w-2xl">
              Runs all 10 corridors sequentially (concurrency 1), injects a
              deliberately false numeric claim per pair before verification, and
              persists resumable metrics.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {evalData && (
              <motion.button
                type="button"
                whileHover={prefersReduced ? undefined : { y: -1 }}
                whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                onClick={handleDownloadJson}
                className="ml-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download JSON</span>
              </motion.button>
            )}

            {canResume && (
              <motion.button
                type="button"
                whileHover={prefersReduced ? undefined : { y: -1 }}
                whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                onClick={() => void handleTriggerEval(true)}
                className="ml-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  Resume ({evalData!.completedPairs}/{evalData!.totalPairs})
                </span>
              </motion.button>
            )}

            <motion.button
              type="button"
              disabled={isRunning}
              whileHover={
                isRunning || prefersReduced ? undefined : { y: -1 }
              }
              whileTap={
                isRunning || prefersReduced ? undefined : { scale: 0.98 }
              }
              onClick={() => void handleTriggerEval(false)}
              className="ml-btn-primary inline-flex items-center gap-1.5 rounded-lg px-5 py-2 text-xs font-semibold disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isRunning ? (
                <>
                  <Loader2
                    className="w-3.5 h-3.5 animate-spin"
                    aria-hidden="true"
                  />
                  <span>
                    Running ({evalData?.completedPairs ?? 0}/
                    {evalData?.totalPairs ?? 10})
                  </span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Run Evaluation (10 pairs)</span>
                </>
              )}
            </motion.button>
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
            {error}
          </div>
        )}

        {isLoading && !evalData && (
          <div className="py-10 text-center text-sm text-slate-500">
            Loading evaluation history...
          </div>
        )}

        {!isLoading && !evalData && (
          <div className="mt-5 rounded-lg bg-slate-50 border border-slate-200/80 p-8 text-center">
            <p className="text-sm font-medium text-slate-700">
              No evaluation runs recorded yet.
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Click &ldquo;Run Evaluation (10 pairs)&rdquo; above to execute the
              full sequential benchmark and planted-error check.
            </p>
          </div>
        )}

        {evalData && (
          <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {[
              {
                label: "Pairs Finished",
                value: `${evalData.completedPairs}/${evalData.totalPairs}`,
                tone: "text-slate-900",
              },
              {
                label: "Claims Researched",
                value: String(evalData.totals.claimsResearched),
                tone: "text-slate-900",
              },
              {
                label: "% Verified",
                value: `${evalData.totals.pctVerified}%`,
                tone: "text-emerald-700",
              },
              {
                label: "% Rejected",
                value: `${evalData.totals.pctRejected}%`,
                tone: "text-red-700",
              },
              {
                label: "% Unchecked",
                value: `${evalData.totals.pctUnchecked}%`,
                tone: "text-slate-700",
              },
            ].map((stat) => (
              <motion.div
                key={stat.label}
                whileHover={prefersReduced ? undefined : { y: -2 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 hover:bg-white hover:border-slate-300 transition-colors"
              >
                <div className="text-xs text-slate-500">{stat.label}</div>
                <div
                  className={`mt-1.5 text-xl font-bold tabular-nums ${stat.tone}`}
                >
                  {stat.value}
                </div>
              </motion.div>
            ))}

            <motion.div
              whileHover={prefersReduced ? undefined : { y: -2 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 hover:bg-white hover:border-slate-300 transition-colors"
            >
              <div className="text-xs text-slate-500">Planted Catch Rate</div>
              <div className="mt-1.5 text-xl font-bold text-[#C9351F] tabular-nums">
                {evalData.totals.plantedCaught}/{evalData.totals.plantedInjected}{" "}
                <span className="text-xs font-medium text-slate-500">
                  ({evalData.totals.plantedCatchRatePct}%)
                </span>
              </div>
            </motion.div>
          </div>
        )}
      </div>

      {evalData && evalData.results.length > 0 && (
        <ScrollReveal>
          <div className="ml-surface rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                Per-Pair Results
              </h2>
              <span className="text-xs text-slate-500 tabular-nums">
                Eval {evalData.evalId.slice(0, 14)} · Updated{" "}
                {new Date(evalData.updatedAt).toLocaleTimeString()}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <th className="py-3 px-4 font-semibold">Corridor</th>
                    <th className="py-3 px-3 font-semibold">Status</th>
                    <th className="py-3 px-3 font-semibold text-right">
                      Total
                    </th>
                    <th className="py-3 px-3 font-semibold text-right">Ver</th>
                    <th className="py-3 px-3 font-semibold text-right">Part</th>
                    <th className="py-3 px-3 font-semibold text-right">Rej</th>
                    <th className="py-3 px-3 font-semibold text-right">
                      Unchk
                    </th>
                    <th className="py-3 px-3 font-semibold text-right">Gaps</th>
                    <th className="py-3 px-3 font-semibold">
                      Sources (O/I/N/X)
                    </th>
                    <th className="py-3 px-3 font-semibold">Planted Test</th>
                    <th className="py-3 px-3 font-semibold text-right">Time</th>
                    <th className="py-3 px-3 font-semibold text-right">
                      Err/Ret/FB
                    </th>
                    <th className="py-3 px-4 font-semibold text-right">
                      Report
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {evalData.results.map((row) => (
                    <tr
                      key={row.pairId}
                      className="hover:bg-slate-50/80 transition-colors"
                    >
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">
                          {row.product}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {row.originCountry} → {row.targetMarket} (
                          {row.businessSize})
                        </div>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={
                            row.status === "completed"
                              ? "text-emerald-700 font-medium"
                              : row.status === "partial_failure"
                                ? "text-amber-700 font-medium"
                                : "text-red-700 font-medium"
                          }
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {row.claimsResearched}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-emerald-700 font-medium">
                        {row.verified}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-amber-700 font-medium">
                        {row.verifiedPartial}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-red-700 font-medium">
                        {row.rejected}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-slate-600">
                        {row.unchecked}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {row.gaps}
                      </td>
                      <td className="py-3 px-3 tabular-nums text-slate-600 whitespace-nowrap">
                        {row.sourceTypes.official}/{row.sourceTypes.industry}/
                        {row.sourceTypes.news}/{row.sourceTypes.other}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        {!row.plantedErrorTest.injected ? (
                          <span className="text-slate-400">skipped</span>
                        ) : row.plantedErrorTest.caught ? (
                          <span className="text-emerald-700 font-medium">
                            caught
                          </span>
                        ) : (
                          <span className="text-red-700 font-medium">
                            missed ({row.plantedErrorTest.status})
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap">
                        {formatDuration(row.runtimeMs)}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums whitespace-nowrap text-slate-600">
                        {row.agentFailures}/{row.retries}/{row.fallbackUses}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {row.runId && onOpenRun ? (
                          <button
                            type="button"
                            onClick={() => onOpenRun(row.runId!)}
                            className="text-[#C9351F] hover:underline font-medium cursor-pointer"
                          >
                            Open
                          </button>
                        ) : (
                          <span className="text-slate-400">—</span>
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
