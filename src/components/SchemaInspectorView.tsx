import { useEffect, useState } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";
import { motion } from "motion/react";
import type {
  AgentTrace,
  ReportSkeleton,
  ResearchPlan,
} from "../types/marketlens";
import { usePrefersReducedMotion } from "./MotionPrimitives";

interface SchemaInspectorViewProps {
  report: ReportSkeleton | null;
  plan: ResearchPlan | null;
  traces: AgentTrace[];
}

export function SchemaInspectorView({
  report,
  plan,
  traces,
}: SchemaInspectorViewProps) {
  const prefersReduced = usePrefersReducedMotion();
  const [mode, setMode] = useState<"output" | "run_api" | "schemas">("output");
  const [schemas, setSchemas] = useState<unknown>(null);
  const [runApiData, setRunApiData] = useState<unknown>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (mode === "schemas" && !schemas) {
      fetch("/api/schemas")
        .then((res) => res.json())
        .then((data) => setSchemas(data.schemas))
        .catch(() => setSchemas({ error: "Failed to load schemas." }));
    }
  }, [mode, schemas]);

  useEffect(() => {
    if (mode === "run_api" && report?.runId) {
      fetch(`/api/runs/${encodeURIComponent(report.runId)}`)
        .then((res) => res.json())
        .then((data) => setRunApiData(data))
        .catch(() =>
          setRunApiData({ error: "Failed to fetch /api/runs/:id" })
        );
    }
  }, [mode, report?.runId]);

  const payload =
    mode === "output"
      ? report ?? {
          note: "Run the analysis to inspect live ReportSkeleton, ResearchPlan, and AgentTrace JSON.",
          traces,
          researchPlan: plan,
        }
      : mode === "run_api"
        ? report?.runId
          ? runApiData ?? { loading: `Fetching /api/runs/${report.runId}...` }
          : { note: "Complete a run first to query GET /api/runs/:id." }
        : schemas ?? { loading: "Fetching /api/schemas..." };

  const jsonText = JSON.stringify(payload, null, 2);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(jsonText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  return (
    <section className="ml-surface rounded-xl overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200">
        <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200/80">
          {(
            [
              { id: "output", label: "Live Run JSON" },
              { id: "run_api", label: "GET /api/runs/:id" },
              { id: "schemas", label: "Shared Schemas" },
            ] as const
          ).map((item) => {
            const active = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setMode(item.id)}
                className={`relative px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? "text-slate-900"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="schema-tab-indicator"
                    transition={{
                      type: "spring",
                      stiffness: 420,
                      damping: 34,
                    }}
                    className="absolute inset-0 rounded-md bg-white shadow-xs border border-slate-200/70"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10">{item.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {report?.runId && (
            <motion.a
              whileHover={prefersReduced ? undefined : { y: -1 }}
              whileTap={prefersReduced ? undefined : { scale: 0.98 }}
              href={`/api/runs/${encodeURIComponent(report.runId)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="ml-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium text-[#C9351F] whitespace-nowrap shrink-0"
            >
              <span>Open JSON</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </motion.a>
          )}

          <motion.button
            type="button"
            whileHover={prefersReduced ? undefined : { y: -1 }}
            whileTap={prefersReduced ? undefined : { scale: 0.98 }}
            onClick={handleCopy}
            className="ml-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? (
              <>
                <Check
                  className="w-3.5 h-3.5 text-emerald-600"
                  aria-hidden="true"
                />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copy JSON</span>
              </>
            )}
          </motion.button>
        </div>
      </div>

      <pre className="p-5 overflow-x-auto text-xs leading-relaxed text-slate-800 bg-slate-50/70 max-h-[640px]">
        {jsonText}
      </pre>
    </section>
  );
}
