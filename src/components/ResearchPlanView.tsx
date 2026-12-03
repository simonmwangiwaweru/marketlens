import { AlertCircle, Compass, Play } from "lucide-react";
import { motion } from "motion/react";
import type {
  AgentError,
  MarketAnalysisInput,
  ResearchPlan,
} from "../types/marketlens";
import { CATEGORY_LABELS } from "../types/marketlens";
import { ScrollReveal, usePrefersReducedMotion } from "./MotionPrimitives";

interface ResearchPlanViewProps {
  plan: ResearchPlan | null;
  input: MarketAnalysisInput;
  isRunning: boolean;
  error: AgentError | string | null;
  onRunPlan: () => void;
}

export function ResearchPlanView({
  plan,
  input,
  isRunning,
  error,
  onRunPlan,
}: ResearchPlanViewProps) {
  const prefersReduced = usePrefersReducedMotion();

  if (isRunning && !plan) {
    return (
      <div
        className="space-y-6"
        aria-busy="true"
        aria-label="Generating research plan"
      >
        <div className="ml-surface p-6 animate-pulse">
          <div className="h-4 w-48 bg-[var(--line)] rounded" />
          <div className="h-6 w-3/4 bg-[var(--line)] rounded mt-3" />
          <div className="h-4 w-full bg-[var(--surface)] rounded mt-4" />
        </div>
      </div>
    );
  }

  const errorMessage =
    typeof error === "string" ? error : (error?.message ?? null);
  const errorCode = typeof error === "string" ? null : (error?.code ?? null);

  if (errorMessage && !plan) {
    return (
      <div
        className="ml-surface p-6"
        style={{ borderColor: "var(--danger-border)" }}
      >
        <div className="flex items-start gap-3">
          <AlertCircle
            className="w-5 h-5 shrink-0 mt-0.5"
            style={{ color: "var(--danger)" }}
            aria-hidden="true"
          />
          <div className="min-w-0">
            <h3 className="text-base font-bold text-[var(--text)]">
              Planning Step Failed
            </h3>
            <p className="text-sm text-[var(--text-muted)] mt-1">
              {errorMessage}
            </p>
            {errorCode && (
              <p className="text-xs text-[var(--text-muted)] mt-2">
                Error code: {errorCode}
              </p>
            )}
            <button
              type="button"
              onClick={onRunPlan}
              className="ml-btn-vermilion mt-4 inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Retry Research Plan
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!plan) {
    return (
      <div className="ml-surface p-6 sm:p-8">
        <div className="max-w-xl">
          <div className="flex items-center gap-2 text-xs font-bold text-[var(--vermilion-deep)]">
            <Compass className="w-4 h-4" aria-hidden="true" />
            <span>Stage 1 · Research Planner</span>
          </div>
          <h3 className="text-xl font-extrabold text-[var(--text)] tracking-tight mt-2 text-balance">
            Ready to scope your export research corridor
          </h3>
          <p className="text-sm text-[var(--text-muted)] leading-relaxed mt-2">
            The Planner converts your brief into a validated 4-pillar
            ResearchPlan covering market demand, competitive landscape, import
            requirements, and target buyer segments tailored to your{" "}
            <span className="font-bold text-[var(--text)]">
              {input.businessSize}
            </span>{" "}
            business scale.
          </p>

          <div className="mt-6 pt-5 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-4">
            <div className="text-xs sm:text-sm text-[var(--text-muted)] flex flex-wrap items-center gap-2">
              <span className="font-bold text-[var(--text)]">
                {input.product}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {input.originCountry} to {input.targetMarket}
              </span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{input.businessSize} enterprise</span>
            </div>

            <motion.button
              type="button"
              onClick={onRunPlan}
              whileHover={prefersReduced ? undefined : { y: -1 }}
              whileTap={prefersReduced ? undefined : { scale: 0.985 }}
              className="ml-btn-vermilion inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-4 h-4" aria-hidden="true" />
              <span>Run Analysis</span>
            </motion.button>
          </div>
        </div>
      </div>
    );
  }

  const totalQuestions = plan.tasks.reduce(
    (sum, t) => sum + t.questions.length,
    0
  );

  return (
    <div className="space-y-6">
      <ScrollReveal>
        <section className="ml-surface p-6">
          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
            <span className="font-bold text-[var(--vermilion-deep)]">
              ResearchPlan Validated
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {plan.input.originCountry} to {plan.input.targetMarket}
            </span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">
              {plan.input.businessSize} business
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {plan.tasks.length} tasks · {totalQuestions} questions
            </span>
          </div>

          <h3 className="text-xl font-extrabold text-[var(--text)] tracking-tight mt-2 text-balance">
            {plan.input.product}
          </h3>
          <p className="text-sm text-[var(--text-muted)] leading-relaxed mt-2 max-w-3xl">
            {plan.summary}
          </p>

          <div className="mt-4 pt-3 border-t border-[var(--line)] flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-muted)] tabular-nums">
            <span>Plan ID: {plan.planId}</span>
            <span aria-hidden="true">·</span>
            <span>
              Generated {new Date(plan.createdAt).toLocaleTimeString()}
            </span>
          </div>
        </section>
      </ScrollReveal>

      <div className="grid grid-cols-1 gap-4">
        {plan.tasks.map((task, idx) => (
          <ScrollReveal key={task.id} delay={idx * 0.04}>
            <article className="ml-surface p-5 flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                  <span className="inline-flex items-center gap-1.5 font-bold text-[var(--text)]">
                    <span className="tabular-nums text-[var(--vermilion)]">
                      0{idx + 1}.
                    </span>
                    <span>{CATEGORY_LABELS[task.category]}</span>
                  </span>
                  <span className="capitalize text-xs text-[var(--text-muted)]">
                    {task.priority} priority
                  </span>
                </div>

                <h4 className="text-base font-extrabold text-[var(--text)] mt-3 tracking-tight">
                  {task.title}
                </h4>
                <p className="text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed mt-1.5">
                  {task.objective}
                </p>

                <div className="mt-4 pt-3.5 border-t border-[var(--line)]">
                  <h5 className="text-xs font-bold text-[var(--text-muted)] mb-2.5">
                    Research Questions ({task.questions.length})
                  </h5>
                  <ol className="rounded-[var(--radius-s)] bg-[var(--surface)] border border-[var(--line)] p-4 space-y-2.5">
                    {task.questions.map((question, qIdx) => (
                      <li
                        key={`${task.id}-q-${qIdx}`}
                        className="flex items-start gap-2.5 text-sm text-[var(--text)] leading-snug"
                      >
                        <span className="text-xs font-bold text-[var(--vermilion)] tabular-nums mt-0.5 shrink-0">
                          {qIdx + 1}.
                        </span>
                        <span>{question}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>

              <div className="mt-5 pt-3 border-t border-[var(--line)] text-xs text-[var(--text-muted)]">
                <span className="font-bold text-[var(--text)]">
                  Target sources:{" "}
                </span>
                <span>{task.targetSources.join(" · ")}</span>
              </div>
            </article>
          </ScrollReveal>
        ))}
      </div>
    </div>
  );
}
