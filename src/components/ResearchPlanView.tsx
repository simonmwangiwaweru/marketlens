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
        <div className="ml-surface rounded-xl p-6 animate-pulse">
          <div className="h-4 w-48 bg-slate-200 rounded" />
          <div className="h-6 w-3/4 bg-slate-200 rounded mt-3" />
          <div className="h-4 w-full bg-slate-100 rounded mt-4" />
          <div className="h-4 w-5/6 bg-slate-100 rounded mt-2" />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="ml-surface rounded-xl p-5 animate-pulse">
              <div className="h-3.5 w-28 bg-slate-200 rounded" />
              <div className="h-5 w-48 bg-slate-200 rounded mt-2.5" />
              <div className="h-3.5 w-full bg-slate-100 rounded mt-3" />
              <div className="space-y-2.5 mt-5 pt-4 border-t border-slate-100">
                <div className="h-3.5 w-full bg-slate-100 rounded" />
                <div className="h-3.5 w-11/12 bg-slate-100 rounded" />
                <div className="h-3.5 w-4/5 bg-slate-100 rounded" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  const errorMessage =
    typeof error === "string" ? error : (error?.message ?? null);
  const errorCode = typeof error === "string" ? null : (error?.code ?? null);

  if (errorMessage && !plan) {
    return (
      <div className="ml-surface rounded-xl p-6 border-red-200">
        <div className="flex items-start gap-3">
          <AlertCircle
            className="w-5 h-5 text-red-600 shrink-0 mt-0.5"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-slate-900">
              Planning Step Failed
            </h3>
            <p className="text-sm text-slate-700 mt-1">{errorMessage}</p>
            {errorCode && (
              <p className="text-xs text-slate-500 mt-2">
                Error code: {errorCode}
              </p>
            )}
            <button
              type="button"
              onClick={onRunPlan}
              className="ml-btn-primary mt-4 inline-flex items-center gap-2 rounded-lg px-5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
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
      <div className="ml-surface rounded-xl p-8 md:p-10">
        <div className="max-w-xl">
          <div className="flex items-center gap-2 text-xs font-medium text-[#E5432A]">
            <Compass className="w-4 h-4" aria-hidden="true" />
            <span>Stage 1 · Research Planner</span>
          </div>
          <h3 className="text-xl font-semibold text-slate-900 tracking-tight mt-2 text-balance">
            Ready to scope your export research corridor
          </h3>
          <p className="text-sm text-slate-600 leading-relaxed mt-2">
            The Planner agent converts your brief into a validated 4-pillar
            ResearchPlan covering market demand, competitive landscape, import
            requirements, and target buyer segments—each tailored to your{" "}
            <span className="font-medium text-slate-900">
              {input.businessSize}
            </span>{" "}
            business scale.
          </p>

          <div className="mt-6 pt-5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
              <span className="font-medium text-slate-800">{input.product}</span>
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
              className="ml-btn-primary inline-flex items-center gap-2 rounded-lg px-5 py-2.5 text-sm font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Run Demo Brief</span>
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
        <section className="ml-surface rounded-xl p-6">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-semibold text-[#C9351F]">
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

          <h3 className="text-xl font-semibold text-slate-900 tracking-tight mt-2 text-balance">
            {plan.input.product}
          </h3>
          <p className="text-sm text-slate-600 leading-relaxed mt-2 max-w-3xl">
            {plan.summary}
          </p>

          <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 tabular-nums">
            <span>Plan ID: {plan.planId}</span>
            <span aria-hidden="true">·</span>
            <span>
              Generated {new Date(plan.createdAt).toLocaleTimeString()}
            </span>
          </div>
        </section>
      </ScrollReveal>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {plan.tasks.map((task, idx) => (
          <ScrollReveal key={task.id} delay={idx * 0.05}>
            <motion.article
              whileHover={prefersReduced ? undefined : { y: -2 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="ml-surface rounded-xl p-5 flex flex-col justify-between h-full hover:border-slate-300 transition-colors"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                    <span className="tabular-nums text-[#E5432A]">
                      0{idx + 1}.
                    </span>
                    <span>{CATEGORY_LABELS[task.category]}</span>
                  </span>
                  <span className="capitalize text-[11px] text-slate-500">
                    {task.priority} priority
                  </span>
                </div>

                <h4 className="text-base font-semibold text-slate-900 mt-3 tracking-tight">
                  {task.title}
                </h4>
                <p className="text-xs text-slate-600 leading-relaxed mt-1.5">
                  {task.objective}
                </p>

                <div className="mt-4 pt-3.5 border-t border-slate-100">
                  <h5 className="text-xs font-semibold text-slate-500 mb-2.5">
                    Research Questions ({task.questions.length})
                  </h5>
                  <ol className="rounded-lg bg-slate-50 border border-slate-200/80 p-3.5 space-y-2.5">
                    {task.questions.map((question, qIdx) => (
                      <li
                        key={`${task.id}-q-${qIdx}`}
                        className="flex items-start gap-2.5 text-sm text-slate-800 leading-snug"
                      >
                        <span className="text-xs font-semibold text-[#E5432A] tabular-nums mt-0.5 shrink-0">
                          {qIdx + 1}.
                        </span>
                        <span>{question}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>

              <div className="mt-5 pt-3 border-t border-slate-100 text-xs text-slate-500">
                <span className="font-medium text-slate-700">
                  Target sources:{" "}
                </span>
                <span>{task.targetSources.join(" · ")}</span>
              </div>
            </motion.article>
          </ScrollReveal>
        ))}
      </div>
    </div>
  );
}
