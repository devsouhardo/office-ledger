"use client";

/**
 * Ambient atmosphere: soft drifting cloud blobs plus slowly rising motes.
 * Decorative only (aria-hidden, pointer-events-none). Positions are derived
 * deterministically from the index so SSR and client markup match (no random).
 * Motion is CSS and gated by prefers-reduced-motion in globals.css, so under
 * reduced motion the clouds simply sit still.
 */

import { useReducedMotion } from "@/lib/use-reduced-motion";

// Cheap deterministic pseudo-random in [0,1) from an integer seed.
function rnd(seed: number) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

type Tone = "light" | "dark";

const CLOUDS: Record<Tone, { x: string; y: string; size: string; color: string; dur: number }[]> = {
  light: [
    { x: "8%", y: "12%", size: "42rem", color: "rgb(75 134 228 / 0.20)", dur: 26 },
    { x: "72%", y: "6%", size: "38rem", color: "rgb(134 97 193 / 0.16)", dur: 30 },
    { x: "54%", y: "62%", size: "46rem", color: "rgb(75 134 228 / 0.14)", dur: 34 },
    { x: "18%", y: "70%", size: "34rem", color: "rgb(230 230 250 / 0.55)", dur: 28 },
  ],
  dark: [
    { x: "12%", y: "10%", size: "44rem", color: "rgb(75 134 228 / 0.30)", dur: 28 },
    { x: "78%", y: "18%", size: "40rem", color: "rgb(134 97 193 / 0.26)", dur: 32 },
    { x: "46%", y: "70%", size: "48rem", color: "rgb(75 134 228 / 0.18)", dur: 36 },
  ],
};

export function Atmosphere({
  tone = "light",
  motes = 18,
  className = "",
}: {
  tone?: Tone;
  motes?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const moteColor = tone === "dark" ? "rgb(255 255 255 / 0.9)" : "rgb(75 134 228 / 0.9)";

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}
    >
      {CLOUDS[tone].map((c, i) => (
        <div
          key={i}
          className="animate-cloud absolute rounded-full"
          style={
            {
              left: c.x,
              top: c.y,
              width: c.size,
              height: c.size,
              background: `radial-gradient(circle, ${c.color}, transparent 68%)`,
              filter: "blur(36px)",
              "--cloud-dur": `${c.dur}s`,
              animationDelay: `${-i * 3}s`,
            } as React.CSSProperties
          }
        />
      ))}

      {!reduce &&
        Array.from({ length: motes }).map((_, i) => {
          const left = rnd(i + 1) * 100;
          const size = 2 + rnd(i + 7) * 4;
          const dur = 7 + rnd(i + 3) * 8;
          const delay = -rnd(i + 5) * dur;
          const opacity = 0.25 + rnd(i + 11) * 0.4;
          return (
            <span
              key={i}
              className="animate-mote absolute bottom-0 rounded-full"
              style={
                {
                  left: `${left}%`,
                  width: size,
                  height: size,
                  background: moteColor,
                  "--mote-dur": `${dur}s`,
                  "--mote-delay": `${delay}s`,
                  "--mote-opacity": opacity,
                } as React.CSSProperties
              }
            />
          );
        })}
    </div>
  );
}
