"use client";

/**
 * Landing-page motion primitives.
 *
 * Small, reusable building blocks for the reimagined landing page. Every
 * primitive has a reduced-motion path: counters land on their final value,
 * gauges render fully swept, and charts render fully drawn. Motion only ever
 * enhances an already-correct resting state — nothing here gates content
 * visibility behind a transition.
 */

import { animate, motion, useInView, useMotionValue, useSpring } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "@/lib/use-reduced-motion";

/* Confident exponential deceleration — mirrors --ease-out-expo in globals.css */
export const EASE_EXPO = [0.16, 1, 0.3, 1] as const;
export const EASE_QUINT = [0.22, 1, 0.36, 1] as const;

/* ── useStartTrigger ──────────────────────────────────────────
 * Returns [ref, started]. `started` flips true once the element scrolls
 * into view (once). Pass `started` to CountUp / Gauge / TrendChart to gate
 * their entrance so numbers animate when the user actually sees them.
 *
 * A mount-based safety timer also flips `started` after ~1.6s regardless of
 * scroll, so headless renderers and no-scroll loads still populate (the
 * resting "0/empty" state never ships as the final paint). For real users
 * the IntersectionObserver almost always fires first. */
export function useStartTrigger(margin = "-80px") {
  const ref = useRef<HTMLDivElement>(null);
  // framer's margin type is a branded string; the cast keeps the call ergonomic.
  const inView = useInView(ref, { once: true, margin: margin as never });
  const [fallback, setFallback] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setFallback(true), 1600);
    return () => clearTimeout(t);
  }, []);
  return [ref, inView || fallback] as const;
}

/* ── CountUp ──────────────────────────────────────────────────
 * Animates 0 → value with exponential ease. Honors reduced motion by
 * jumping straight to the final value. */
export function CountUp({
  value,
  start = true,
  duration = 1.4,
  decimals = 0,
  prefix = "",
  suffix = "",
}: {
  value: number;
  start?: boolean;
  duration?: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
}) {
  const reduce = useReducedMotion();
  const [n, setN] = useState(0);
  const current = useRef(0);

  useEffect(() => {
    if (!start) return;
    if (reduce) {
      setN(value);
      current.current = value;
      return;
    }
    // Animate from whatever is on screen now: 0 on first reveal (the boot
    // count-up), or the previous value for live updates (a smooth +1 tick).
    const from = current.current;
    const controls = animate(from, value, {
      duration: from === 0 ? duration : 0.5,
      ease: EASE_EXPO,
      onUpdate: (v) => {
        current.current = v;
        setN(v);
      },
    });
    return () => controls.stop();
  }, [start, value, duration, reduce]);

  const display = decimals > 0 ? n.toFixed(decimals) : Math.round(n).toLocaleString();
  return (
    <span style={{ fontVariantNumeric: "tabular-nums" }}>
      {prefix}
      {display}
      {suffix}
    </span>
  );
}

/* ── Reveal ───────────────────────────────────────────────────
 * Scroll-into-view entrance. Reduced motion fades only (no translate). */
export function Reveal({
  children,
  delay = 0,
  y = 22,
  className,
}: {
  children: React.ReactNode;
  delay?: number;
  y?: number;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: "-80px" as never });
  const [fallback, setFallback] = useState(false);

  // Safety net: reveal after a beat even if the observer never fires (headless
  // renderers, no-scroll loads, background tabs) so a section never ships blank.
  useEffect(() => {
    const t = setTimeout(() => setFallback(true), 1600);
    return () => clearTimeout(t);
  }, []);

  const shown = inView || fallback;

  if (reduce) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      ref={ref}
      className={className}
      initial={{ opacity: 0, y }}
      animate={{ opacity: shown ? 1 : 0, y: shown ? 0 : y }}
      transition={{ duration: 0.6, ease: EASE_EXPO, delay: inView ? delay : 0 }}
    >
      {children}
    </motion.div>
  );
}

/* ── Gauge ────────────────────────────────────────────────────
 * Circular progress ring that sweeps 0 → value. The arc is the brand's
 * key metric motif (the Performance Index). Track + progress are concentric
 * SVG circles; the progress stroke animates via stroke-dashoffset. */
export function Gauge({
  value,
  max = 100,
  size = 132,
  stroke = 11,
  start = true,
  decimals = 0,
  label,
  caption,
}: {
  value: number;
  max?: number;
  size?: number;
  stroke?: number;
  start?: boolean;
  decimals?: number;
  label?: string;
  caption?: string;
}) {
  const reduce = useReducedMotion();
  const radius = (size - stroke) / 2;
  const circ = 2 * Math.PI * radius;
  const pct = Math.max(0, Math.min(value / max, 1));
  const target = circ * (1 - pct);

  return (
    <div
      className="relative inline-flex items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`gauge-grad-${size}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--color-office-blue)" />
            <stop offset="100%" stopColor="var(--color-office-purple)" />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--color-secondary)"
          strokeWidth={stroke}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={`url(#gauge-grad-${size})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circ}
          initial={{ strokeDashoffset: reduce ? target : circ }}
          animate={start ? { strokeDashoffset: target } : undefined}
          transition={{ duration: 1.5, ease: EASE_EXPO }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-3xl font-bold tracking-tight text-[var(--color-foreground)]">
          <CountUp value={value} start={start} decimals={decimals} />
        </span>
        {label && (
          <span className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">
            {label}
          </span>
        )}
      </div>
      {caption && <span className="sr-only">{caption}</span>}
    </div>
  );
}

/* ── TrendChart ───────────────────────────────────────────────
 * Compact area + line chart whose line draws on (stroke pathLength) and
 * whose fill fades in just after. Reduced motion renders it fully drawn. */
export function TrendChart({
  data,
  labels,
  start = true,
  min = 60,
  max = 100,
  height = 132,
}: {
  data: number[];
  labels?: string[];
  start?: boolean;
  min?: number;
  max?: number;
  height?: number;
}) {
  const reduce = useReducedMotion();
  // viewBox spans the full plot horizontally (0..W); the SVG stretches to the
  // container via preserveAspectRatio="none", and the line keeps its weight via
  // non-scaling-stroke. Dots and labels are HTML overlays positioned by the
  // same x-percentage, so line, dots, and month labels stay aligned at any width.
  const W = 100;
  const H = height;
  const padY = 12;

  const points = data.map((v, i) => {
    const xPct = data.length > 1 ? (i / (data.length - 1)) * 100 : 50;
    const clamped = Math.max(min, Math.min(max, v));
    const y = H - padY - ((clamped - min) / (max - min)) * (H - padY * 2);
    return { xPct, y };
  });

  const line = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${((p.xPct / 100) * W).toFixed(2)} ${p.y.toFixed(1)}`)
    .join(" ");
  const area = `${line} L ${W} ${H - padY} L 0 ${H - padY} Z`;

  return (
    <div className="w-full">
      <div className="relative" style={{ height }}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="block h-full w-full overflow-visible"
          role="img"
          aria-label="Monthly attendance trend, rising over the period"
        >
          <defs>
            <linearGradient id="trend-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--color-office-blue)" stopOpacity="0.26" />
              <stop offset="100%" stopColor="var(--color-office-blue)" stopOpacity="0" />
            </linearGradient>
          </defs>

          {[0.25, 0.5, 0.75].map((g) => (
            <line
              key={g}
              x1={0}
              x2={W}
              y1={padY + g * (H - padY * 2)}
              y2={padY + g * (H - padY * 2)}
              stroke="var(--color-border)"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
              strokeDasharray="2 4"
            />
          ))}

          <motion.path
            d={area}
            fill="url(#trend-fill)"
            initial={{ opacity: reduce ? 1 : 0 }}
            animate={start ? { opacity: 1 } : undefined}
            transition={{ duration: 0.7, ease: EASE_EXPO, delay: reduce ? 0 : 0.5 }}
          />
          <motion.path
            d={line}
            fill="none"
            stroke="var(--color-office-blue)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
            initial={{ pathLength: reduce ? 1 : 0 }}
            animate={start ? { pathLength: 1 } : undefined}
            transition={{ duration: 1.4, ease: EASE_EXPO }}
          />
        </svg>

        {/* Dots as HTML overlay so they stay circular and aligned to the line */}
        {points.map((p, i) => (
          <motion.span
            key={i}
            className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--color-office-blue)] bg-[var(--color-card)]"
            style={{ left: `${p.xPct}%`, top: `${(p.y / H) * 100}%` }}
            initial={{ opacity: reduce ? 1 : 0, scale: reduce ? 1 : 0 }}
            animate={start ? { opacity: 1, scale: 1 } : undefined}
            transition={{ duration: 0.3, ease: EASE_EXPO, delay: reduce ? 0 : 0.6 + i * 0.08 }}
          />
        ))}
      </div>
      {labels && (
        <div className="mt-1.5 flex justify-between text-[10px] font-medium text-[var(--color-muted-foreground)]">
          {labels.map((l) => (
            <span key={l}>{l}</span>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── StatusBadge ──────────────────────────────────────────────
 * Status is conveyed by label AND a colored dot — never color alone, per
 * the colorblind-safe accessibility requirement. */
export type LedgerStatus = "present" | "remote" | "late" | "on_leave" | "absent";

const STATUS_STYLES: Record<LedgerStatus, { label: string; cls: string; dot: string }> = {
  present: { label: "Present", cls: "badge-success", dot: "var(--color-success)" },
  remote: { label: "Remote", cls: "badge-info", dot: "var(--color-info)" },
  late: { label: "Late", cls: "badge-caution", dot: "var(--color-caution)" },
  on_leave: { label: "On leave", cls: "badge-warning", dot: "var(--color-warning)" },
  absent: { label: "Absent", cls: "badge-danger", dot: "var(--color-danger)" },
};

export function StatusBadge({ status, pulse = false }: { status: LedgerStatus; pulse?: boolean }) {
  const s = STATUS_STYLES[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${s.cls}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${pulse ? "motion-safe:animate-[pulse-dot_1.8s_ease-in-out_infinite]" : ""}`}
        style={{ backgroundColor: s.dot }}
      />
      {s.label}
    </span>
  );
}

/* ── TiltCard ─────────────────────────────────────────────────
 * Subtle pointer-following 3D tilt for a floating panel. Spring-smoothed so it
 * feels weighted, not twitchy. Disabled entirely under reduced motion and on
 * touch (mousemove doesn't fire), where it renders as a plain wrapper. */
export function TiltCard({
  children,
  className,
  max = 5,
}: {
  children: React.ReactNode;
  className?: string;
  max?: number;
}) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const rotateX = useSpring(useMotionValue(0), { stiffness: 140, damping: 18, mass: 0.4 });
  const rotateY = useSpring(useMotionValue(0), { stiffness: 140, damping: 18, mass: 0.4 });

  if (reduce) {
    return <div className={className}>{children}</div>;
  }

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    rotateY.set(px * max * 2);
    rotateX.set(-py * max * 2);
  };

  const reset = () => {
    rotateX.set(0);
    rotateY.set(0);
  };

  return (
    <motion.div
      ref={ref}
      onMouseMove={handleMove}
      onMouseLeave={reset}
      style={{ rotateX, rotateY, transformPerspective: 1300 }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/* ── DemoTag ──────────────────────────────────────────────────
 * Small pill marking a region as an auto-playing preview, so controls that
 * look clickable (Approve, Invite, Create) read as intentional demos rather
 * than dead buttons. `tone` matches light vs navy surfaces. */
export function DemoTag({
  tone = "light",
  className = "",
}: {
  tone?: "light" | "dark";
  className?: string;
}) {
  const dark = tone === "dark";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${className} ${
        dark
          ? "bg-white/10 text-white/70"
          : "bg-[var(--color-primary-muted)] text-[var(--color-primary-text)]"
      }`}
    >
      <span className="relative flex h-1.5 w-1.5">
        <span className="absolute inline-flex h-full w-full rounded-full bg-[var(--color-office-blue)] opacity-70 motion-safe:animate-ping" />
        <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[var(--color-office-blue)]" />
      </span>
      Live preview
    </span>
  );
}

/* ── LiveDot ──────────────────────────────────────────────────
 * Small "live" indicator: a steady dot with a slow pulsing halo. */
export function LiveDot({ label = "Live" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[var(--color-success)]">
      <span className="relative flex h-2 w-2">
        <span className="absolute inline-flex h-full w-full rounded-full bg-[var(--color-success)] opacity-60 motion-safe:animate-ping" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--color-success)]" />
      </span>
      {label}
    </span>
  );
}
