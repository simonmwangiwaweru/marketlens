import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import type {
  AgentError,
  AgentTrace,
  MarketAnalysisInput,
  ReportSkeleton,
  ResearchPlan,
} from "../types/marketlens";
import { AgentTracePanel } from "./AgentTracePanel";
import { usePrefersReducedMotion } from "./MotionPrimitives";
import { ResearchPlanView } from "./ResearchPlanView";
import { SchemaInspectorView } from "./SchemaInspectorView";

export type InspectorTab = "trace" | "plan" | "json";

interface InspectorDrawerProps {
  open: boolean;
  initialTab?: InspectorTab;
  onClose: () => void;
  traces: AgentTrace[];
  isRunning: boolean;
  plan: ResearchPlan | null;
  report: ReportSkeleton | null;
  input: MarketAnalysisInput;
  error: AgentError | string | null;
  onRunPlan: () => void;
}

const INSPECTOR_TABS: { id: InspectorTab; label: string }[] = [
  { id: "trace", label: "Execution Trace" },
  { id: "plan", label: "Research Plan" },
  { id: "json", label: "JSON & Schemas" },
];

export function InspectorDrawer({
  open,
  initialTab = "trace",
  onClose,
  traces,
  isRunning,
  plan,
  report,
  input,
  error,
  onRunPlan,
}: InspectorDrawerProps) {
  const prefersReduced = usePrefersReducedMotion();
  const [activeTab, setActiveTab] = useState<InspectorTab>(initialTab);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
    }
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="no-print fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-labelledby="inspector-drawer-title"
        >
          {/* Backdrop */}
          <motion.div
            initial={prefersReduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={prefersReduced ? undefined : { opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            aria-hidden="true"
          />

          {/* Slide-over panel */}
          <motion.aside
            initial={prefersReduced ? false : { x: "100%" }}
            animate={{ x: 0 }}
            exit={prefersReduced ? undefined : { x: "100%" }}
            transition={{ duration: 0.26, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full max-w-3xl h-full bg-[var(--canvas)] text-[var(--text)] border-l border-[var(--line)] shadow-2xl flex flex-col"
          >
            <div className="px-6 py-4 border-b border-[var(--line)] flex items-center justify-between gap-4">
              <div>
                <h2
                  id="inspector-drawer-title"
                  className="text-base font-bold text-[var(--text)]"
                >
                  Inspect Verification &amp; JSON
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Pipeline telemetry, research task plan, and validated JSON
                  outputs
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close verification inspector"
                className="ml-btn-secondary px-3 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
                <span>Close</span>
              </button>
            </div>

            <div className="px-6 py-3 border-b border-[var(--line)] bg-[var(--surface)]">
              <div
                role="tablist"
                aria-label="Inspector views"
                className="inline-flex flex-wrap items-center gap-1 p-1 rounded-[12px] bg-[var(--canvas)] border border-[var(--line)]"
              >
                {INSPECTOR_TABS.map((tab) => {
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setActiveTab(tab.id)}
                      className={`px-4 py-2 text-xs font-semibold rounded-[9px] transition-colors cursor-pointer whitespace-nowrap ${
                        isActive
                          ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)]"
                          : "text-[var(--text-muted)] hover:text-[var(--text)]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {activeTab === "trace" && (
                <AgentTracePanel traces={traces} isRunning={isRunning} />
              )}

              {activeTab === "plan" && (
                <ResearchPlanView
                  plan={plan}
                  input={input}
                  isRunning={isRunning}
                  error={error}
                  onRunPlan={() => {
                    onClose();
                    onRunPlan();
                  }}
                />
              )}

              {activeTab === "json" && (
                <SchemaInspectorView
                  report={report}
                  plan={plan}
                  traces={traces}
                />
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
