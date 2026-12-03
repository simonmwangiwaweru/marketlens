import { useEffect, useRef, useState } from "react";
import { Monitor, Moon, SlidersHorizontal, Sun, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { usePrefersReducedMotion } from "./MotionPrimitives";

export type ThemeMode = "system" | "light" | "dark";
export type TextScale = "100" | "115" | "130";

interface DisplaySettings {
  theme: ThemeMode;
  scale: TextScale;
  highContrast: boolean;
  pauseAnimations: boolean;
}

const STORAGE_KEY = "marketlens_display_settings_v1";

const DEFAULT_SETTINGS: DisplaySettings = {
  theme: "system",
  scale: "100",
  highContrast: false,
  pauseAnimations: false,
};

function loadInitialSettings(): DisplaySettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<DisplaySettings>;
    return {
      theme:
        parsed.theme === "light" ||
        parsed.theme === "dark" ||
        parsed.theme === "system"
          ? parsed.theme
          : "system",
      scale:
        parsed.scale === "115" ||
        parsed.scale === "130" ||
        parsed.scale === "100"
          ? parsed.scale
          : "100",
      highContrast: Boolean(parsed.highContrast),
      pauseAnimations: Boolean(parsed.pauseAnimations),
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function applySettingsToDom(settings: DisplaySettings) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.setAttribute("data-theme", settings.theme);
  root.setAttribute("data-a11y-scale", settings.scale);

  if (settings.highContrast) {
    root.setAttribute("data-a11y-contrast", "high");
  } else {
    root.removeAttribute("data-a11y-contrast");
  }

  if (settings.pauseAnimations) {
    root.setAttribute("data-a11y-motion", "paused");
  } else {
    root.removeAttribute("data-a11y-motion");
  }
}

export function DisplayControlsPopover() {
  const prefersReduced = usePrefersReducedMotion();
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState<DisplaySettings>(loadInitialSettings);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    applySettingsToDom(settings);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore storage quota errors
    }
  }, [settings]);

  useEffect(() => {
    if (!open) return;

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };

    window.addEventListener("keydown", handleKey);
    window.addEventListener("mousedown", handleClickOutside);
    return () => {
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("mousedown", handleClickOutside);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Display and accessibility settings"
        className="ml-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium whitespace-nowrap shrink-0 cursor-pointer"
      >
        <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
        <span className="hidden sm:inline">Display</span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            role="dialog"
            aria-label="Display and accessibility preferences"
            initial={prefersReduced ? false : { opacity: 0, y: 8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReduced ? undefined : { opacity: 0, y: 6, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] ml-surface p-5 shadow-xl z-50"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--line)]">
              <h2 className="text-sm font-bold text-[var(--text)]">
                Display &amp; Accessibility
              </h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close display settings"
                className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface)] cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 space-y-5">
              {/* Theme selector */}
              <div>
                <span className="block text-xs font-semibold text-[var(--text-muted)] mb-2">
                  Theme
                </span>
                <div
                  role="radiogroup"
                  aria-label="Color theme"
                  className="grid grid-cols-3 gap-1 p-1 rounded-[12px] bg-[var(--surface)] border border-[var(--line)]"
                >
                  {(
                    [
                      { id: "system", label: "System", Icon: Monitor },
                      { id: "light", label: "Light", Icon: Sun },
                      { id: "dark", label: "Dark", Icon: Moon },
                    ] as const
                  ).map(({ id, label, Icon }) => {
                    const active = settings.theme === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() =>
                          setSettings((s) => ({ ...s, theme: id }))
                        }
                        className={`inline-flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-semibold rounded-[9px] transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? "bg-[var(--surface-elevated)] text-[var(--text)] shadow-xs border border-[var(--line)]"
                            : "text-[var(--text-muted)] hover:text-[var(--text)]"
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Text size selector */}
              <div>
                <span className="block text-xs font-semibold text-[var(--text-muted)] mb-2">
                  Text Size
                </span>
                <div
                  role="radiogroup"
                  aria-label="Text size scale"
                  className="grid grid-cols-3 gap-1 p-1 rounded-[12px] bg-[var(--surface)] border border-[var(--line)]"
                >
                  {(["100", "115", "130"] as const).map((scaleVal) => {
                    const active = settings.scale === scaleVal;
                    return (
                      <button
                        key={scaleVal}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() =>
                          setSettings((s) => ({ ...s, scale: scaleVal }))
                        }
                        className={`py-2 px-2 text-xs font-semibold rounded-[9px] tabular-nums transition-colors cursor-pointer whitespace-nowrap ${
                          active
                            ? "bg-[var(--surface-elevated)] text-[var(--text)] shadow-xs border border-[var(--line)]"
                            : "text-[var(--text-muted)] hover:text-[var(--text)]"
                        }`}
                      >
                        {scaleVal}%
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* High Contrast & Pause Animations toggles */}
              <div className="space-y-3 pt-2 border-t border-[var(--line)]">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <label
                      htmlFor="a11y-high-contrast"
                      className="text-sm font-medium text-[var(--text)] cursor-pointer"
                    >
                      High Contrast
                    </label>
                    <p className="text-xs text-[var(--text-muted)]">
                      Stronger borders and text contrast
                    </p>
                  </div>
                  <button
                    id="a11y-high-contrast"
                    type="button"
                    role="switch"
                    aria-checked={settings.highContrast}
                    onClick={() =>
                      setSettings((s) => ({
                        ...s,
                        highContrast: !s.highContrast,
                      }))
                    }
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors cursor-pointer ${
                      settings.highContrast
                        ? "bg-[var(--vermilion)]"
                        : "bg-[var(--line-strong)]"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                        settings.highContrast
                          ? "translate-x-5"
                          : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div>
                    <label
                      htmlFor="a11y-pause-motion"
                      className="text-sm font-medium text-[var(--text)] cursor-pointer"
                    >
                      Pause Animations
                    </label>
                    <p className="text-xs text-[var(--text-muted)]">
                      Disable transitions and motion
                    </p>
                  </div>
                  <button
                    id="a11y-pause-motion"
                    type="button"
                    role="switch"
                    aria-checked={settings.pauseAnimations}
                    onClick={() =>
                      setSettings((s) => ({
                        ...s,
                        pauseAnimations: !s.pauseAnimations,
                      }))
                    }
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 transition-colors cursor-pointer ${
                      settings.pauseAnimations
                        ? "bg-[var(--vermilion)]"
                        : "bg-[var(--line-strong)]"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`inline-block h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
                        settings.pauseAnimations
                          ? "translate-x-5"
                          : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
