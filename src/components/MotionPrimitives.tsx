import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useScroll, useSpring } from "motion/react";

function computeReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  const mediaReduced = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;
  const a11yPaused =
    document.documentElement.getAttribute("data-a11y-motion") === "paused";
  return mediaReduced || a11yPaused;
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(computeReducedMotion);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(computeReducedMotion());
    mq.addEventListener("change", sync);

    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-a11y-motion"],
    });

    return () => {
      mq.removeEventListener("change", sync);
      observer.disconnect();
    };
  }, []);

  return reduced;
}

export function ScrollProgressBar() {
  const prefersReduced = usePrefersReducedMotion();
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 240,
    damping: 32,
    restDelta: 0.001,
  });

  if (prefersReduced) return null;

  return (
    <motion.div
      aria-hidden="true"
      className="no-print absolute bottom-0 left-0 right-0 h-[2px] origin-left bg-[var(--vermilion)]"
      style={{ scaleX }}
    />
  );
}

export function ScrollReveal({
  children,
  className = "",
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
}) {
  const prefersReduced = usePrefersReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.08 }}
      transition={{
        duration: 0.42,
        delay,
        ease: [0.16, 1, 0.3, 1],
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function ShuffleSwap({
  valueKey,
  children,
  className = "",
}: {
  valueKey: string | number;
  children: ReactNode;
  className?: string;
}) {
  const prefersReduced = usePrefersReducedMotion();

  if (prefersReduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={valueKey}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className={className}
      >
        {children}
      </motion.div>
    </AnimatePresence>
  );
}
