"use client";

/**
 * Pinned, scroll-scrubbed sequence. The section is a tall scroll runway; its
 * inner panel sticks while scroll progress advances through the steps: a ghost
 * numeral crossfades, the active step's copy swaps, a rail fills, and a live
 * glass demo of that step plays (invite flow, office setup, live workday).
 * Under reduced motion it collapses to a plain static list (no pinning).
 */

import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  useScroll,
  useTransform,
} from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { DemoTag, EASE_EXPO, StatusBadge } from "./primitives";

export type Step = { n: string; title: string; body: string; icon: LucideIcon };

export function PinnedSteps({
  steps,
  heading,
  intro,
}: {
  steps: Step[];
  heading: string;
  intro: string;
}) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);

  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });

  useMotionValueEvent(scrollYProgress, "change", (v) => {
    setActive(Math.min(steps.length - 1, Math.max(0, Math.floor(v * steps.length))));
  });

  const railWidth = useTransform(scrollYProgress, (v) => {
    const scaled = Math.min(steps.length - 0.0001, v * steps.length);
    return `${Math.round((scaled - Math.floor(scaled)) * 100)}%`;
  });

  if (reduce) {
    return (
      <section className="border-b border-[var(--color-border)] bg-[var(--color-office-navy)] px-4 py-20 text-white sm:px-6 lg:px-8">
        <div className="mx-auto max-w-3xl">
          <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">{heading}</h2>
          <p className="mt-4 text-white/70">{intro}</p>
          <ol className="mt-10 space-y-6">
            {steps.map((s) => (
              <li key={s.title} className="flex gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-sm font-bold">
                  {s.n}
                </span>
                <div>
                  <h3 className="text-lg font-semibold">{s.title}</h3>
                  <p className="mt-1 text-sm text-white/70">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>
    );
  }

  const StepIcon = steps[active].icon;
  const Demo = DEMOS[active] ?? DEMOS[0];

  return (
    <section
      ref={ref}
      className="relative bg-[var(--color-office-navy)] text-white"
      style={{ height: `calc(100vh + ${steps.length * 40}vh)` }}
    >
      <div className="sticky top-0 flex h-[100svh] items-center overflow-hidden px-4 sm:px-6 lg:px-8">
        {/* depth */}
        <div className="animate-grid-drift pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.04)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.04)_1px,transparent_1px)] bg-[size:38px_38px] [mask-image:radial-gradient(ellipse_70%_60%_at_50%_50%,black,transparent_75%)]" />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_55%_at_30%_45%,rgb(75_134_228_/_0.20),transparent_70%)]" />

        {/* ghost numeral */}
        <AnimatePresence mode="popLayout">
          <motion.span
            key={steps[active].n}
            initial={{ opacity: 0, y: 50, filter: "blur(16px)" }}
            animate={{ opacity: 0.06, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -50, filter: "blur(16px)" }}
            transition={{ duration: 0.5, ease: EASE_EXPO }}
            className="pointer-events-none absolute -left-[3vw] top-1/2 -translate-y-1/2 select-none text-[40vw] font-bold leading-none tracking-tighter text-white lg:text-[26vw]"
            aria-hidden="true"
          >
            {steps[active].n}
          </motion.span>
        </AnimatePresence>

        <div className="relative mx-auto grid w-full max-w-6xl items-center gap-10 lg:grid-cols-2 lg:gap-16">
          {/* text column */}
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[color-mix(in_srgb,var(--color-office-lavender)_75%,transparent)]">
              {heading}
            </p>
            <div className="mt-6 min-h-[13rem]">
              <AnimatePresence mode="wait">
                <motion.div
                  key={active}
                  initial={{ opacity: 0, y: 24 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -24 }}
                  transition={{ duration: 0.45, ease: EASE_EXPO }}
                >
                  <span className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl border border-white/15 bg-white/[0.06] backdrop-blur-sm">
                    <StepIcon className="h-6 w-6 text-[var(--color-office-lavender)]" />
                  </span>
                  <h2 className="text-balance text-3xl font-bold tracking-tight sm:text-5xl">
                    {steps[active].title}
                  </h2>
                  <p className="mt-4 max-w-md text-pretty text-lg text-white/72">
                    {steps[active].body}
                  </p>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* rail */}
            <div className="mt-10 flex max-w-md items-center gap-3">
              {steps.map((s, i) => (
                <div key={s.n} className="flex flex-1 items-center gap-3">
                  <span
                    className={`text-xs font-semibold tabular-nums transition-colors duration-300 ${i <= active ? "text-white" : "text-white/35"}`}
                  >
                    {s.n}
                  </span>
                  <span className="relative h-0.5 flex-1 overflow-hidden rounded-full bg-white/15">
                    {i < active && (
                      <span className="absolute inset-0 bg-[var(--color-office-blue)]" />
                    )}
                    {i === active && (
                      <motion.span
                        style={{ width: railWidth }}
                        className="absolute inset-y-0 left-0 bg-[var(--color-office-blue)]"
                      />
                    )}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* demo column */}
          <div className="relative min-h-[18rem]">
            <DemoTag tone="dark" className="absolute -top-7 right-0 z-10" />
            <AnimatePresence mode="wait">
              <motion.div
                key={active}
                initial={{ opacity: 0, y: 28, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -20, scale: 0.98 }}
                transition={{ duration: 0.5, ease: EASE_EXPO }}
              >
                <Demo />
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ── Per-step demos (glass on navy) ─────────────────────────── */

function InviteDemo() {
  const email = "ava@acme.co";
  const [n, setN] = useState(0);
  const [joined, setJoined] = useState(false);
  useEffect(() => {
    let i = 0;
    const type = setInterval(() => {
      i += 1;
      setN(i);
      if (i >= email.length) {
        clearInterval(type);
        setTimeout(() => setJoined(true), 500);
      }
    }, 70);
    return () => clearInterval(type);
  }, []);
  const typed = n >= email.length;

  return (
    <div className="glass-dark rounded-2xl p-5">
      <p className="text-sm font-semibold text-white">Invite teammates</p>
      <div className="mt-3 flex items-center gap-2">
        <div className="flex flex-1 items-center rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-white">
          {email.slice(0, n)}
          {!typed && (
            <span className="animate-caret ml-0.5 inline-block h-4 w-0.5 bg-[var(--color-office-blue)]" />
          )}
        </div>
        <motion.span
          animate={{ scale: typed ? [1, 0.94, 1] : 1 }}
          transition={{ duration: 0.4 }}
          className="rounded-lg bg-[var(--color-primary-solid)] px-3 py-2 text-sm font-semibold text-white"
        >
          Invite
        </motion.span>
      </div>
      <AnimatePresence>
        {joined && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: EASE_EXPO }}
            className="mt-3 flex items-center gap-3 rounded-lg border border-white/10 bg-white/5 p-3"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--color-office-lavender)] text-xs font-bold text-[var(--color-office-navy)]">
              AT
            </span>
            <div className="flex-1">
              <p className="text-sm font-medium text-white">Ava Thompson</p>
              <p className="text-xs text-white/55">Design</p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--color-success)]">
              <svg
                viewBox="0 0 24 24"
                className="h-3.5 w-3.5"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path className="animate-draw-check" d="M20 6 9 17l-5-5" />
              </svg>
              Invited
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const OFFICE_RULES = [
  "Office hours 9:00 to 18:00",
  "Remote allowed: 2 days a week",
  "Late grace period: 10 minutes",
];

function OfficeDemo() {
  const [on, setOn] = useState(0);
  useEffect(() => {
    let i = 0;
    const id = setInterval(() => {
      i += 1;
      setOn(i);
      if (i >= OFFICE_RULES.length) clearInterval(id);
    }, 520);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="glass-dark rounded-2xl p-5">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-white">Headquarters</p>
        <span className="text-xs text-white/55">4th Avenue, Floor 6</span>
      </div>
      <ul className="mt-4 space-y-2">
        {OFFICE_RULES.map((rule, i) => {
          const active = i < on;
          return (
            <li
              key={rule}
              className="flex items-center justify-between rounded-lg border border-white/10 bg-white/5 px-3 py-2.5"
            >
              <span className="text-sm text-white/85">{rule}</span>
              <span
                className="relative h-5 w-9 rounded-full transition-colors duration-300"
                style={{
                  backgroundColor: active ? "var(--color-office-blue)" : "rgb(255 255 255 / 0.18)",
                }}
              >
                <motion.span
                  layout
                  className="absolute top-0.5 h-4 w-4 rounded-full bg-white"
                  style={{ left: active ? "1.25rem" : "0.125rem" }}
                />
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const RUN_ROWS = [
  { initials: "AT", name: "Ava Thompson", status: "present" as const, time: "9:02" },
  { initials: "MR", name: "Marcus Reed", status: "remote" as const, time: "9:11" },
  { initials: "SO", name: "Sam Okafor", status: "present" as const, time: "8:58" },
];

function RunDemo() {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let i = 0;
    const id = setInterval(() => {
      i += 1;
      setCount(i);
      if (i >= RUN_ROWS.length) clearInterval(id);
    }, 420);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="glass-dark rounded-2xl p-5">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm font-semibold text-white">Live today</p>
        <span className="rounded-full bg-[var(--color-success)]/20 px-2.5 py-0.5 text-xs font-semibold text-[var(--color-success)]">
          {38 + count} present
        </span>
      </div>
      <ul className="space-y-1.5">
        {RUN_ROWS.map((row, i) => (
          <motion.li
            key={row.name}
            initial={{ opacity: 0, x: -10 }}
            animate={i < count ? { opacity: 1, x: 0 } : { opacity: 0.25, x: -10 }}
            transition={{ duration: 0.4, ease: EASE_EXPO }}
            className="flex items-center gap-3 rounded-lg border border-white/10 bg-white/5 px-3 py-2"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/12 text-[10px] font-bold text-white">
              {row.initials}
            </span>
            <span className="flex-1 text-sm text-white/90">{row.name}</span>
            <span className="text-xs tabular-nums text-white/45">{row.time}</span>
            <StatusBadge status={row.status} />
          </motion.li>
        ))}
      </ul>
    </div>
  );
}

const DEMOS = [InviteDemo, OfficeDemo, RunDemo];
