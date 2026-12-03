import { useEffect, useRef } from "react";
import {
  ArrowRight,
  CheckCircle2,
  ExternalLink,
  FileSearch,
  Play,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { motion } from "motion/react";
import type { MarketAnalysisInput } from "../types/marketlens";
import { ScrollReveal, usePrefersReducedMotion } from "./MotionPrimitives";

const COSMIC_GLOBE_VIDEO_SRC =
  "/assets/aistudio/gemini_generated_video_21041ef5_d7b327e0.mp4";

interface PreRunSpecimenProps {
  input: MarketAnalysisInput;
  onRunAnalysis: () => void;
  onOpenInspector: () => void;
}

export function PreRunSpecimen({
  input,
  onRunAnalysis,
  onOpenInspector,
}: PreRunSpecimenProps) {
  const prefersReduced = usePrefersReducedMotion();
  const cardRef = useRef<HTMLElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const visibleRef = useRef(true);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (prefersReduced) {
      vid.pause();
      if (vid.readyState >= 1) {
        vid.currentTime = 3.6;
      }
    } else if (visibleRef.current) {
      void vid.play().catch(() => {});
    }
  }, [prefersReduced]);

  useEffect(() => {
    const card = cardRef.current;
    const vid = videoRef.current;
    if (!card || !vid) return;

    const io = new IntersectionObserver(
      (entries) => {
        const isVisible = Boolean(entries[0]?.isIntersecting);
        visibleRef.current = isVisible;
        if (isVisible && !prefersReduced) {
          void vid.play().catch(() => {});
        } else {
          vid.pause();
        }
      },
      { threshold: 0.05 }
    );
    io.observe(card);
    return () => io.disconnect();
  }, [prefersReduced]);

  return (
    <div className="space-y-6">
      {/* Main Pre-Run Brief CTA & 3-Metric Trust Strip with seamless cosmic globe backdrop */}
      <ScrollReveal>
        <section
          ref={cardRef}
          className="relative overflow-hidden rounded-[var(--radius-m)] border border-[#24283A] bg-[#080B13] text-white p-6 sm:p-8 space-y-6 print:bg-white print:text-black print:border-slate-300"
        >
          {/* Seamless unframed rotating globe & starfield backdrop */}
          <div
            aria-hidden="true"
            className="no-print pointer-events-none absolute inset-y-0 right-0 w-full md:w-[82%] lg:w-[78%]"
          >
            <video
              ref={videoRef}
              src={COSMIC_GLOBE_VIDEO_SRC}
              autoPlay={!prefersReduced}
              loop
              muted
              playsInline
              preload="auto"
              onLoadedMetadata={() => {
                const vid = videoRef.current;
                if (vid && prefersReduced) {
                  vid.currentTime = 3.6;
                  vid.pause();
                }
              }}
              className="w-full h-full object-cover object-[50%_72%] opacity-100"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-[#080B13]/85 via-[#080B13]/25 to-transparent" />
            <div className="absolute inset-0 bg-gradient-to-t from-[#080B13]/45 via-transparent to-transparent" />
          </div>

          <div className="relative z-10 space-y-3 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
              <span
                className="print:text-black"
                style={{ color: "var(--highlight)" }}
              >
                Live Verification Specimen
              </span>
              <span aria-hidden="true" className="text-[#8E93A6] print:text-black">
                ·
              </span>
              <span className="text-[#C8CAD6] font-medium print:text-black">
                {input.originCountry} → {input.targetMarket}
              </span>
            </div>

            <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight text-balance print:text-black">
              Get a source-checked export brief in ~60 seconds
            </h2>

            <p className="text-sm sm:text-base text-[#C8CAD6] leading-relaxed max-w-xl print:text-black">
              Demand, competitors, import rules, and buyers—every claim is
              checked against its actual source page before it ever reaches your
              report.
            </p>
          </div>

          {/* 3-Metric Trust Strip */}
          <div className="relative z-10 grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <div className="rounded-[var(--radius-s)] border border-white/15 bg-[#080B13]/35 px-4 py-3.5 print:bg-white print:border-slate-300">
              <div className="text-xl font-extrabold text-white tabular-nums print:text-black">
                4 Export Dimensions
              </div>
              <p className="text-xs text-[#A9AEC2] mt-0.5 print:text-black">
                Demand, competitors, rules, and buyer channels
              </p>
            </div>
            <div className="rounded-[var(--radius-s)] border border-white/15 bg-[#080B13]/35 px-4 py-3.5 print:bg-white print:border-slate-300">
              <div className="text-xl font-extrabold text-white tabular-nums print:text-black">
                100% Source-Fetched
              </div>
              <p className="text-xs text-[#A9AEC2] mt-0.5 print:text-black">
                Server fetches every URL to audit quotes and numbers
              </p>
            </div>
            <div className="rounded-[var(--radius-s)] border border-white/15 bg-[#080B13]/35 px-4 py-3.5 print:bg-white print:border-slate-300">
              <div className="text-xl font-extrabold text-white tabular-nums print:text-black">
                0 Uncited Claims
              </div>
              <p className="text-xs text-[#A9AEC2] mt-0.5 print:text-black">
                Unsupported facts are removed and logged transparently
              </p>
            </div>
          </div>

          <div className="relative z-10 pt-4 border-t border-white/12 flex flex-wrap items-center justify-between gap-4 print:border-slate-300">
            <div className="text-sm text-[#C8CAD6] flex flex-wrap items-center gap-2 print:text-black">
              <span className="font-semibold text-white print:text-black">
                {input.product}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {input.originCountry} → {input.targetMarket}
              </span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">{input.businessSize} business</span>
            </div>

            <div className="no-print flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={onOpenInspector}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-[14px] border border-white/25 bg-[#080B13]/40 text-white hover:bg-[#1B2033]/70 hover:border-white/45 transition-colors text-sm font-medium cursor-pointer"
              >
                <FileSearch className="w-4 h-4" aria-hidden="true" />
                <span>Inspect Pipeline &amp; JSON</span>
              </button>

              <motion.button
                type="button"
                onClick={onRunAnalysis}
                whileHover={prefersReduced ? undefined : { y: -1 }}
                whileTap={prefersReduced ? undefined : { scale: 0.985 }}
                className="ml-btn-vermilion inline-flex items-center gap-2 px-6 py-3 text-sm font-bold cursor-pointer whitespace-nowrap shrink-0"
              >
                <Play className="w-4 h-4" aria-hidden="true" />
                <span>Run Live Analysis</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </motion.button>
            </div>
          </div>
        </section>
      </ScrollReveal>

      {/* Pre-Expanded Sample Verified Finding Proof Card */}
      <ScrollReveal delay={0.05}>
        <section
          className="ml-surface p-6 sm:p-8 space-y-5"
          aria-labelledby="sample-finding-heading"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--line)]">
            <div>
              <span className="text-xs font-semibold text-[var(--vermilion-deep)]">
                Sample Verified Finding
              </span>
              <h3
                id="sample-finding-heading"
                className="text-lg font-bold text-[var(--text)] mt-0.5"
              >
                Kenyan Spices → United Arab Emirates (Import Rules Preview)
              </h3>
            </div>
            <span className="text-xs font-medium text-[var(--text-muted)] tabular-nums">
              Example output format
            </span>
          </div>

          <div className="rounded-[var(--radius-s)] border border-[var(--line)] bg-[var(--surface-elevated)] p-5 space-y-3.5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1 flex-1 min-w-[220px]">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-[var(--text-muted)] tabular-nums">
                    C14
                  </span>
                  <span aria-hidden="true" className="text-[var(--text-muted)]">
                    ·
                  </span>
                  <span
                    className="inline-flex items-center gap-1.5 font-semibold px-2.5 py-0.5 rounded-full text-xs"
                    style={{
                      color: "var(--success)",
                      backgroundColor: "var(--success-bg)",
                      border: "1px solid var(--success-border)",
                    }}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    Official Customs Portal
                  </span>
                </div>
                <p className="text-base font-medium text-[var(--text)] leading-relaxed pt-1">
                  Commercial food and spice shipments entering the UAE require
                  Food Import &amp; Re-Export System (FIRS) registration, a
                  valid health certificate, and bilingual Arabic-English
                  packaging labels prior to customs clearance.
                </p>
              </div>

              <span
                className="inline-flex items-center gap-1.5 text-xs font-bold whitespace-nowrap shrink-0 px-3 py-1 rounded-full tabular-nums"
                style={{
                  color: "var(--success)",
                  backgroundColor: "var(--success-bg)",
                  border: "1px solid var(--success-border)",
                }}
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>Verified · 94% confidence</span>
              </span>
            </div>

            <div className="pt-3 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text)]">
                <span>Dubai Municipality — Food Trade &amp; Import Guide</span>
                <ExternalLink
                  className="w-3.5 h-3.5 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
              </span>
              <span className="font-medium text-[var(--vermilion-deep)]">
                Supporting passage open
              </span>
            </div>

            <div className="rounded-[var(--radius-s)] bg-[var(--surface)] border border-[var(--line)] px-4 py-3 text-sm text-[var(--text)] space-y-1.5">
              <blockquote className="leading-relaxed italic">
                &ldquo;All imported food consignments must be registered in the
                Food Import &amp; Re-Export System (FIRS), accompanied by an
                approved health certificate and compliant Arabic/English
                labeling before release.&rdquo;
              </blockquote>
              <p className="text-xs text-[var(--text-muted)] not-italic">
                Verification check: Exact passage matched on fetched source
                document; authority confirmed as official portal.
              </p>
            </div>
          </div>
        </section>
      </ScrollReveal>

      {/* Generic AI Search vs. MarketLens Mini Comparison */}
      <ScrollReveal delay={0.08}>
        <section
          className="ml-surface p-6 sm:p-8"
          aria-labelledby="comparison-heading"
        >
          <h3
            id="comparison-heading"
            className="text-lg font-bold text-[var(--text)] mb-4"
          >
            Why MarketLens outperforms generic AI search
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-[var(--radius-s)] border border-[var(--line)] bg-[var(--surface)] p-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--danger)]">
                <XCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Generic AI Search</span>
              </div>
              <ul className="space-y-2 text-sm text-[var(--text-muted)] leading-relaxed">
                <li>• Blends outdated statistics with plausible guesses</li>
                <li>• Cites URLs without reading or quoting the full page</li>
                <li>• Mixes blog opinions with official customs regulations</li>
              </ul>
            </div>

            <div
              className="rounded-[var(--radius-s)] p-5 space-y-3"
              style={{
                backgroundColor: "var(--success-bg)",
                border: "1px solid var(--success-border)",
              }}
            >
              <div
                className="flex items-center gap-2 text-sm font-bold"
                style={{ color: "var(--success)" }}
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>MarketLens Verification</span>
              </div>
              <ul className="space-y-2 text-sm text-[var(--text)] leading-relaxed">
                <li>• Fetches every source URL on the server to audit text</li>
                <li>• Drops claims whose quotes or numbers fail page checks</li>
                <li>
                  • Flags non-official regulatory claims for authority sign-off
                </li>
              </ul>
            </div>
          </div>
        </section>
      </ScrollReveal>
    </div>
  );
}
