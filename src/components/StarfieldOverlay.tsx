import { useMemo } from "react";

export type StarfieldDensity = "hero" | "editorial" | "sparse" | "minimal";
export type StarfieldTone = "adaptive" | "dark";

interface StarfieldOverlayProps {
  density?: StarfieldDensity;
  tone?: StarfieldTone;
  seed?: number;
  className?: string;
}

interface StarSpec {
  id: number;
  xPct: number;
  yPct: number;
  radius: number;
  baseOpacity: number;
  tint: "neutral" | "cool" | "warm";
  isFourPoint: boolean;
  twinkle: boolean;
  durationSec: number;
  delaySec: number;
}

function createRng(seedValue: number) {
  let s = seedValue >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const COUNT_BY_DENSITY: Record<StarfieldDensity, number> = {
  hero: 58,
  editorial: 74,
  sparse: 42,
  minimal: 28,
};

export function StarfieldOverlay({
  density = "editorial",
  tone = "adaptive",
  seed = 19,
  className = "",
}: StarfieldOverlayProps) {
  const stars = useMemo<StarSpec[]>(() => {
    const rand = createRng(seed * 977 + density.length * 131);
    const total = COUNT_BY_DENSITY[density];
    const items: StarSpec[] = [];

    for (let i = 0; i < total; i++) {
      const xPct = 1.5 + rand() * 97;
      const yPct = 4 + rand() * 92;
      const tier = rand();
      const fourPointCount =
        density === "minimal" ? 3 : density === "sparse" ? 5 : 8;
      const isFourPoint = i < fourPointCount;

      const radius = isFourPoint
        ? 4.6 + rand() * 2.4
        : tier > 0.78
          ? 1.75
          : tier > 0.42
            ? 1.25
            : 0.9;

      const baseOpacity =
        tone === "dark"
          ? isFourPoint
            ? 0.9
            : tier > 0.72
              ? 0.8
              : 0.38 + rand() * 0.36
          : isFourPoint
            ? 0.46
            : tier > 0.72
              ? 0.42
              : 0.22 + rand() * 0.16;

      const tintRoll = rand();
      const tint: StarSpec["tint"] =
        tintRoll > 0.82 ? "cool" : tintRoll < 0.1 ? "warm" : "neutral";

      const twinkle = isFourPoint || i % 4 === 0;
      const durationSec = 3.0 + rand() * 3.2;
      const delaySec = -(rand() * 6.0);

      items.push({
        id: i,
        xPct,
        yPct,
        radius,
        baseOpacity,
        tint,
        isFourPoint,
        twinkle,
        durationSec,
        delaySec,
      });
    }
    return items;
  }, [density, tone, seed]);

  return (
    <div
      aria-hidden="true"
      className={`no-print pointer-events-none absolute inset-0 overflow-hidden select-none ${className}`}
    >
      <svg className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
        {stars.map((star) => {
          const fill =
            tone === "dark"
              ? star.tint === "cool"
                ? "#DCE8FF"
                : star.tint === "warm"
                  ? "#F3FAD2"
                  : "#FFFFFF"
              : "var(--star-accent-color)";

          const animStyle = star.twinkle
            ? ({
                animation: `ml-star-twinkle ${star.durationSec.toFixed(2)}s ease-in-out ${star.delaySec.toFixed(2)}s infinite`,
                ["--star-min" as string]: (star.baseOpacity * 0.35).toFixed(2),
                ["--star-max" as string]: Math.min(1, star.baseOpacity).toFixed(2),
              } as React.CSSProperties)
            : undefined;

          if (star.isFourPoint) {
            const r = star.radius;
            const c = r * 0.22;
            const d = `M 0 ${-r} Q 0 ${-c} ${r} 0 Q 0 ${c} 0 ${r} Q 0 ${c} ${-r} 0 Q 0 ${-c} 0 ${-r} Z`;
            return (
              <svg
                key={star.id}
                x={`${star.xPct.toFixed(2)}%`}
                y={`${star.yPct.toFixed(2)}%`}
                width="18"
                height="18"
                viewBox="-9 -9 18 18"
                overflow="visible"
              >
                <path
                  d={d}
                  fill={fill}
                  opacity={star.baseOpacity}
                  style={animStyle}
                />
              </svg>
            );
          }

          return (
            <circle
              key={star.id}
              cx={`${star.xPct.toFixed(2)}%`}
              cy={`${star.yPct.toFixed(2)}%`}
              r={star.radius}
              fill={fill}
              opacity={star.baseOpacity}
              style={animStyle}
            />
          );
        })}
      </svg>
    </div>
  );
}
