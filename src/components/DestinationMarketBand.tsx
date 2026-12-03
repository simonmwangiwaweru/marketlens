import { useEffect, useRef } from "react";
import { ArrowRight, BarChart3 } from "lucide-react";
import { motion } from "motion/react";
import type { MarketAnalysisInput } from "../types/marketlens";
import { ScrollReveal, usePrefersReducedMotion } from "./MotionPrimitives";
import { StarfieldOverlay } from "./StarfieldOverlay";

const NIGHT_SKYLINE_VIDEO_SRC =
  "/assets/aistudio/marketlens_night_skyline.mp4";

interface DestinationMarketBandProps {
  input: MarketAnalysisInput;
  onScopeMarket: () => void;
  onOpenEval: () => void;
}

export function DestinationMarketBand({
  input,
  onScopeMarket,
  onOpenEval,
}: DestinationMarketBandProps) {
  const prefersReduced = usePrefersReducedMotion();
  const sectionRef = useRef<HTMLElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const visibleRef = useRef(false);

  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (prefersReduced) {
      vid.pause();
      if (vid.readyState >= 1) {
        vid.currentTime = 3.5;
      }
    } else if (visibleRef.current) {
      void vid.play().catch(() => {});
    }
  }, [prefersReduced]);

  useEffect(() => {
    const section = sectionRef.current;
    const vid = videoRef.current;
    if (!section || !vid) return;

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
    io.observe(section);
    return () => io.disconnect();
  }, [prefersReduced]);

  return (
    <section
      ref={sectionRef}
      aria-labelledby="destination-market-heading"
      className="no-print relative overflow-hidden bg-[#121218] text-white border-t border-[#2C2C3A]"
    >
      {/* Left-margin star continuity matching the #121218 night skyline sky */}
      <StarfieldOverlay
        tone="dark"
        density="minimal"
        seed={89}
        className="w-full md:w-[45%] right-auto"
      />
      {/* Seamless unframed starry night sky, rising moon & city skyline backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 w-full md:w-[68%] lg:w-[62%]"
      >
        <video
          ref={videoRef}
          src={NIGHT_SKYLINE_VIDEO_SRC}
          autoPlay={!prefersReduced}
          loop
          muted
          playsInline
          preload="metadata"
          onLoadedMetadata={() => {
            const vid = videoRef.current;
            if (vid && prefersReduced) {
              vid.currentTime = 3.5;
              vid.pause();
            }
          }}
          className="w-full h-full object-cover object-[50%_72%] opacity-100"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#121218] via-[#121218]/45 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#121218]/35 via-transparent to-[#121218]/25" />
      </div>

      {/* Soft readable scrim on narrow screens where text spans full width */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[#121218]/60 md:bg-transparent"
      />

      <div className="relative z-10 max-w-[1360px] mx-auto px-4 sm:px-8 py-14 sm:py-20">
        <ScrollReveal>
          <div className="max-w-xl space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm font-bold text-[#A1A1B0]">
              <span style={{ color: "var(--highlight)" }}>
                Destination Market Entry
              </span>
              <span aria-hidden="true" className="text-[#6E6E82]">
                ·
              </span>
              <span>
                {input.originCountry} → {input.targetMarket}
              </span>
            </div>

            <h2
              id="destination-market-heading"
              className="text-2xl sm:text-4xl font-extrabold text-white tracking-tight text-balance"
            >
              From global trade corridors to real city buyers
            </h2>

            <p className="text-sm sm:text-base text-[#A1A1B0] leading-relaxed">
              Move from orbital planning to commercial execution in{" "}
              <span className="font-semibold text-white">
                {input.targetMarket}
              </span>
              —with customs requirements, distributor channels, and wholesale
              pricing checked against live public portals before shipment.
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-3">
              <motion.button
                type="button"
                onClick={onScopeMarket}
                whileHover={prefersReduced ? undefined : { y: -1 }}
                whileTap={prefersReduced ? undefined : { scale: 0.985 }}
                className="ml-btn-vermilion inline-flex items-center gap-2 px-5 py-3 text-sm font-bold cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Scope Target Market</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </motion.button>

              <button
                type="button"
                onClick={onOpenEval}
                className="inline-flex items-center gap-2 px-4 py-3 min-h-[46px] rounded-[14px] border border-[#2C2C3A] bg-[#1C1C26]/70 text-white hover:bg-[#252533] hover:border-[#424256] transition-colors text-sm font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                <BarChart3 className="w-4 h-4" aria-hidden="true" />
                <span>View Verification Benchmark</span>
              </button>
            </div>
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}
