import { useState, type FormEvent } from "react";
import { ArrowRight, RotateCcw, Shuffle } from "lucide-react";
import { motion } from "motion/react";
import type { BusinessSize, MarketAnalysisInput } from "../types/marketlens";
import { DEMO_INPUT } from "../types/marketlens";
import { ShuffleSwap, usePrefersReducedMotion } from "./MotionPrimitives";

interface AnalysisBriefFormProps {
  value: MarketAnalysisInput;
  onChange: (next: MarketAnalysisInput) => void;
  onSubmit: () => void;
  isRunning: boolean;
}

const SIZE_OPTIONS: {
  value: BusinessSize;
  label: string;
  hint: string;
}[] = [
  { value: "micro", label: "Micro", hint: "1–9 staff · air / small-batch LCL" },
  {
    value: "small",
    label: "Small",
    hint: "10–49 staff · LCL / regional distributors",
  },
  {
    value: "medium",
    label: "Medium",
    hint: "50–249 staff · full container & retail",
  },
];

const QUICK_CORRIDORS: {
  id: string;
  label: string;
  input: MarketAnalysisInput;
}[] = [
  {
    id: "spices-uae",
    label: "Kenyan Spices → UAE",
    input: DEMO_INPUT,
  },
  {
    id: "avocados-nl",
    label: "Hass Avocados → Netherlands",
    input: {
      product: "Fresh Hass avocados",
      originCountry: "Kenya",
      targetMarket: "Netherlands",
      businessSize: "small",
    },
  },
  {
    id: "arabica-jp",
    label: "Roasted Arabica → Japan",
    input: {
      product: "Specialty roasted Arabica coffee",
      originCountry: "Kenya",
      targetMarket: "Japan",
      businessSize: "micro",
    },
  },
];

const SHUFFLE_CORRIDORS: MarketAnalysisInput[] = [
  ...QUICK_CORRIDORS.map((c) => c.input),
  {
    product: "Shelled macadamia nut kernels",
    originCountry: "Kenya",
    targetMarket: "Germany",
    businessSize: "medium",
  },
  {
    product: "Dried organic mango slices",
    originCountry: "Kenya",
    targetMarket: "United Kingdom",
    businessSize: "small",
  },
];

export function AnalysisBriefForm({
  value,
  onChange,
  onSubmit,
  isRunning,
}: AnalysisBriefFormProps) {
  const prefersReduced = usePrefersReducedMotion();
  const [shuffleIndex, setShuffleIndex] = useState(0);

  const isDemoValues =
    value.product === DEMO_INPUT.product &&
    value.originCountry === DEMO_INPUT.originCountry &&
    value.targetMarket === DEMO_INPUT.targetMarket &&
    value.businessSize === DEMO_INPUT.businessSize;

  const productTrim = value.product.trim();
  const originTrim = value.originCountry.trim();
  const targetTrim = value.targetMarket.trim();

  const productValid = productTrim.length >= 2 && productTrim.length <= 200;
  const originValid = originTrim.length >= 2 && originTrim.length <= 100;
  const targetValid = targetTrim.length >= 2 && targetTrim.length <= 100;
  const isValid = productValid && originValid && targetValid;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!isValid || isRunning) return;
    onSubmit();
  };

  const handleShuffleCorridor = () => {
    if (isRunning) return;
    const nextIdx = (shuffleIndex + 1) % SHUFFLE_CORRIDORS.length;
    setShuffleIndex(nextIdx);
    onChange(SHUFFLE_CORRIDORS[nextIdx]);
  };

  const activeSizeMeta = SIZE_OPTIONS.find(
    (s) => s.value === value.businessSize
  );

  return (
    <section
      id="brief"
      className="ml-surface p-6 sm:p-7"
      aria-labelledby="brief-heading"
    >
      <div className="flex items-start justify-between gap-3 pb-4 border-b border-[var(--line)]">
        <div>
          <h2
            id="brief-heading"
            className="text-lg font-extrabold text-[var(--text)] tracking-tight"
          >
            Export Market Brief
          </h2>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            Enter your product, origin, and target destination
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <motion.button
            type="button"
            onClick={handleShuffleCorridor}
            disabled={isRunning}
            whileHover={prefersReduced ? undefined : { y: -1 }}
            whileTap={prefersReduced ? undefined : { scale: 0.97 }}
            title="Load a different sample export product and target country"
            className="group inline-flex items-center gap-1.5 rounded-[12px] border border-[var(--line-strong)] bg-[var(--surface-elevated)] px-3 py-2 text-xs font-semibold text-[var(--text)] hover:bg-[var(--surface)] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Shuffle
              className="w-3.5 h-3.5 text-[var(--vermilion)] transition-transform duration-300 group-hover:rotate-180"
              aria-hidden="true"
            />
            <span>Try Example</span>
          </motion.button>

          {!isDemoValues && (
            <button
              type="button"
              onClick={() => {
                setShuffleIndex(0);
                onChange(DEMO_INPUT);
              }}
              disabled={isRunning}
              className="inline-flex items-center gap-1 px-2 py-2 text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-5">
        <ShuffleSwap valueKey={shuffleIndex} className="space-y-4">
          <div>
            <div className="flex items-baseline justify-between gap-2 mb-1.5">
              <label
                htmlFor="product-input"
                className="block text-sm font-semibold text-[var(--text)]"
              >
                Product or Category
              </label>
              <span className="text-xs text-[var(--text-muted)] tabular-nums">
                {value.product.length}/200
              </span>
            </div>
            <input
              id="product-input"
              type="text"
              required
              minLength={2}
              maxLength={200}
              value={value.product}
              disabled={isRunning}
              onChange={(e) => onChange({ ...value, product: e.target.value })}
              placeholder="e.g., Kenyan spices and blends"
              className="ml-input w-full px-3.5 py-2.5 text-sm disabled:opacity-60"
            />
            {!productValid && value.product.length > 0 && (
              <p className="mt-1.5 text-xs text-[var(--danger)]">
                Enter 2 to 200 characters.
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="origin-input"
                className="block text-sm font-semibold text-[var(--text)] mb-1.5"
              >
                Origin Country
              </label>
              <input
                id="origin-input"
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={value.originCountry}
                disabled={isRunning}
                onChange={(e) =>
                  onChange({ ...value, originCountry: e.target.value })
                }
                placeholder="e.g., Kenya"
                className="ml-input w-full px-3.5 py-2.5 text-sm disabled:opacity-60"
              />
            </div>

            <div>
              <label
                htmlFor="target-input"
                className="block text-sm font-semibold text-[var(--text)] mb-1.5"
              >
                Target Market
              </label>
              <input
                id="target-input"
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={value.targetMarket}
                disabled={isRunning}
                onChange={(e) =>
                  onChange({ ...value, targetMarket: e.target.value })
                }
                placeholder="e.g., United Arab Emirates"
                className="ml-input w-full px-3.5 py-2.5 text-sm disabled:opacity-60"
              />
            </div>
          </div>
        </ShuffleSwap>

        {/* 3 one-tap sample corridor chips */}
        <div>
          <span className="block text-xs font-semibold text-[var(--text-muted)] mb-2">
            Sample corridors
          </span>
          <div className="flex flex-wrap gap-2">
            {QUICK_CORRIDORS.map((corridor, idx) => {
              const isMatch =
                value.product === corridor.input.product &&
                value.targetMarket === corridor.input.targetMarket;
              return (
                <button
                  key={corridor.id}
                  type="button"
                  disabled={isRunning}
                  onClick={() => {
                    setShuffleIndex(idx);
                    onChange(corridor.input);
                  }}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer disabled:opacity-50 ${
                    isMatch
                      ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-fg)] border-[var(--btn-primary-bg)]"
                      : "bg-[var(--surface)] text-[var(--text)] border-[var(--line)] hover:border-[var(--line-strong)]"
                  }`}
                >
                  {corridor.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <span className="block text-sm font-semibold text-[var(--text)] mb-1.5">
            Business Size
          </span>
          <div
            role="radiogroup"
            aria-label="Business size"
            className="grid grid-cols-3 gap-1 p-1 rounded-[12px] bg-[var(--surface)] border border-[var(--line)]"
          >
            {SIZE_OPTIONS.map((option) => {
              const active = value.businessSize === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={isRunning}
                  onClick={() =>
                    onChange({ ...value, businessSize: option.value })
                  }
                  className={`relative min-h-[44px] py-2 px-3 text-xs font-semibold rounded-[9px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? "text-[var(--text)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text)]"
                  } disabled:opacity-60`}
                >
                  {active && (
                    <motion.span
                      layoutId="business-size-pill"
                      transition={{
                        type: "spring",
                        stiffness: 420,
                        damping: 34,
                      }}
                      className="absolute inset-0 rounded-[9px] bg-[var(--surface-elevated)] shadow-xs border border-[var(--line)]"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">{option.label}</span>
                </button>
              );
            })}
          </div>
          {activeSizeMeta && (
            <p className="mt-2 text-xs text-[var(--text-muted)]">
              {activeSizeMeta.hint}
            </p>
          )}
        </div>

        <div className="pt-1">
          <motion.button
            type="submit"
            disabled={!isValid || isRunning}
            whileHover={
              !isValid || isRunning || prefersReduced ? undefined : { y: -1 }
            }
            whileTap={
              !isValid || isRunning || prefersReduced
                ? undefined
                : { scale: 0.985 }
            }
            className="group ml-btn-vermilion w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-bold disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="sr-only">
              {isRunning
                ? "Building source-checked brief..."
                : "Analyze Export Market — Build cited brief"}
            </span>
            {isRunning ? (
              <span>Checking sources &amp; building brief...</span>
            ) : (
              <span
                aria-hidden="true"
                className="relative h-5 overflow-hidden inline-flex flex-col items-center justify-center"
              >
                <span className="opacity-0 select-none pointer-events-none px-1">
                  Build source-checked brief
                </span>
                <span className="absolute inset-0 flex items-center justify-center transition-all duration-250 ease-out group-hover:-translate-y-full group-hover:opacity-0 motion-reduce:transition-none motion-reduce:group-hover:translate-y-0 motion-reduce:group-hover:opacity-100">
                  Analyze Export Market
                </span>
                <span className="absolute inset-0 flex items-center justify-center translate-y-full opacity-0 transition-all duration-250 ease-out group-hover:translate-y-0 group-hover:opacity-100 motion-reduce:hidden">
                  Build source-checked brief
                </span>
              </span>
            )}
            {!isRunning && (
              <ArrowRight
                className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1 motion-reduce:transform-none"
                aria-hidden="true"
              />
            )}
          </motion.button>
        </div>
      </form>
    </section>
  );
}
