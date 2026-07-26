"use client";

/**
 * Scroll-triggered product recreations for the landing body:
 *  - ManagerInboxCard  : the action queue clearing itself, one item at a time
 *  - EmployeeWorkdayCard: an employee's day, checked in and on track
 *  - AnalyticsBoard     : the Performance Index gauge + monthly trend + KPIs
 *
 * Each animates when scrolled into view and renders a complete resting state
 * for no-JS / reduced-motion.
 */

import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Clock3, ListChecks, MapPin } from "lucide-react";
import { useEffect, useState } from "react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { cn } from "@/lib/utils";
import { CountUp, EASE_EXPO, Gauge, TrendChart, useStartTrigger } from "./primitives";

/* ── ManagerInboxCard ────────────────────────────────────────── */
const INBOX = [
  { title: "Late arrival", who: "Lena Ortiz", done: "Approved" },
  { title: "Remote request", who: "Marcus Reed", done: "Approved" },
  { title: "Workplace complaint", who: "Facilities", done: "Routed" },
];

export function ManagerInboxCard() {
  const [ref, started] = useStartTrigger();
  const reduce = useReducedMotion();
  const [cleared, setCleared] = useState(0);

  useEffect(() => {
    if (!started) return;
    if (reduce) {
      setCleared(INBOX.length);
      return;
    }
    const timers = INBOX.map((_, i) =>
      setTimeout(() => setCleared((c) => Math.max(c, i + 1)), 600 + i * 700),
    );
    return () => timers.forEach(clearTimeout);
  }, [started, reduce]);

  const open = INBOX.length - cleared;

  return (
    <div ref={ref} className="glass-strong overflow-hidden rounded-2xl">
      <div className="flex items-center justify-between border-b border-[var(--color-border)] bg-white/40 px-4 py-3">
        <div className="flex items-center gap-2">
          <ListChecks className="h-4 w-4 text-[var(--color-primary-text)]" />
          <span className="text-sm font-semibold text-[var(--color-foreground)]">
            Manager inbox
          </span>
        </div>
        <span
          className="rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors duration-500"
          style={{
            backgroundColor:
              open === 0 ? "var(--color-success-surface)" : "var(--color-primary-muted)",
            color: open === 0 ? "var(--color-success-text)" : "var(--color-primary-text)",
          }}
        >
          {open === 0 ? "Queue clear" : `${open} to decide`}
        </span>
      </div>
      <ul className="divide-y divide-[var(--color-border)]">
        {INBOX.map((item, i) => {
          const isDone = i < cleared;
          return (
            <li key={item.title} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="flex items-center gap-3">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors duration-500"
                  style={{
                    backgroundColor: isDone
                      ? "var(--color-success-surface)"
                      : "var(--color-caution-surface)",
                    color: isDone ? "var(--color-success-text)" : "var(--color-caution-text)",
                  }}
                >
                  {isDone ? (
                    <svg
                      viewBox="0 0 24 24"
                      className="h-4 w-4"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path className="animate-draw-check" d="M20 6 9 17l-5-5" />
                    </svg>
                  ) : (
                    <Clock3 className="h-4 w-4" />
                  )}
                </span>
                <div>
                  <p className="text-sm font-medium text-[var(--color-foreground)]">{item.title}</p>
                  <p className="text-xs text-[var(--color-muted-foreground)]">{item.who}</p>
                </div>
              </div>
              <span
                className="text-xs font-semibold transition-colors duration-500"
                style={{
                  color: isDone ? "var(--color-success-text)" : "var(--color-caution-text)",
                }}
              >
                {isDone ? item.done : "Needs review"}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ── EmployeeWorkdayCard ─────────────────────────────────────── */
const INITIAL_TASKS = [
  { label: "Submit Q2 expense report", done: true },
  { label: "Review onboarding doc", done: true },
  { label: "Prep standup notes", done: false },
];

export function EmployeeWorkdayCard() {
  const [ref, started] = useStartTrigger();
  const reduce = useReducedMotion();

  // Real, fake-but-interactive state: visitors can actually check tasks off,
  // flip their check-in mode, and cancel the leave request.
  const [tasks, setTasks] = useState(INITIAL_TASKS);
  const [mode, setMode] = useState<"office" | "remote">("office");
  const [leaveCancelled, setLeaveCancelled] = useState(false);

  const doneCount = tasks.filter((t) => t.done).length;
  const allDone = doneCount === tasks.length;

  const toggleTask = (i: number) =>
    setTasks((prev) => prev.map((t, idx) => (idx === i ? { ...t, done: !t.done } : t)));

  return (
    <div ref={ref} className="glass-strong overflow-hidden rounded-2xl">
      <div className="flex items-center justify-between border-b border-[var(--color-border)] bg-white/40 px-4 py-3">
        <div className="flex items-center gap-2">
          <MapPin className="h-4 w-4 text-[var(--color-success-text)]" />
          <span className="text-sm font-semibold text-[var(--color-foreground)]">My workday</span>
        </div>
        <span className="text-xs text-[var(--color-muted-foreground)]">Today</span>
      </div>

      <div className="space-y-3 p-4">
        {/* Check-in: tap to switch Office / Remote */}
        <motion.button
          type="button"
          onClick={() => setMode((m) => (m === "office" ? "remote" : "office"))}
          initial={reduce ? false : { opacity: 0, y: 8 }}
          animate={started ? { opacity: 1, y: 0 } : undefined}
          transition={{ duration: 0.45, ease: EASE_EXPO }}
          aria-label={`Checked in, working from ${mode === "office" ? "office" : "home"}. Activate to switch.`}
          className="flex w-full items-center justify-between rounded-lg border border-[var(--color-success-border)] bg-[var(--color-success-surface)] px-3.5 py-3 text-left transition-shadow hover:shadow-[0_8px_20px_rgb(10_31_61_/_0.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2"
        >
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-5 w-5 text-[var(--color-success-text)]" />
            <div>
              <p className="text-sm font-semibold text-[var(--color-foreground)]">Checked in</p>
              <p className="text-xs text-[var(--color-muted-foreground)]">
                {mode === "office" ? "Office" : "Remote"} · 9:08 AM
              </p>
            </div>
          </div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={mode}
              initial={reduce ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? undefined : { opacity: 0, y: -4 }}
              transition={{ duration: 0.18 }}
              className="rounded-full bg-[var(--color-card)] px-2.5 py-1 text-xs font-semibold"
              style={{
                color: mode === "office" ? "var(--color-success-text)" : "var(--color-info-text)",
              }}
            >
              {mode === "office" ? "Present" : "Remote"}
            </motion.span>
          </AnimatePresence>
        </motion.button>

        {/* Tasks: tap any row to check it off */}
        <div className="rounded-lg border border-[var(--color-border)] p-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-semibold text-[var(--color-foreground)]">
              Today&apos;s tasks
            </p>
            <span
              className="inline-flex items-center gap-1 text-[11px] font-medium"
              style={{
                color: allDone ? "var(--color-success-text)" : "var(--color-muted-foreground)",
              }}
            >
              {allDone && (
                <svg
                  viewBox="0 0 24 24"
                  className="h-3 w-3"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path className="animate-draw-check" d="M20 6 9 17l-5-5" />
                </svg>
              )}
              {allDone ? (
                "All done"
              ) : (
                <>
                  <CountUp value={doneCount} start={started} duration={0.4} /> of {tasks.length}{" "}
                  done
                </>
              )}
            </span>
          </div>
          <ul className="space-y-0.5">
            {tasks.map((task, i) => (
              <motion.li
                key={task.label}
                initial={reduce ? { opacity: 0 } : { opacity: 0, x: -6 }}
                animate={started ? { opacity: 1, x: 0 } : undefined}
                transition={{ duration: 0.35, ease: EASE_EXPO, delay: reduce ? 0 : 0.15 + i * 0.1 }}
              >
                {/* biome-ignore lint/a11y/useSemanticElements: ARIA APG custom checkbox — a native input cannot carry this animated mark */}
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={task.done}
                  onClick={() => toggleTask(i)}
                  className="flex w-full items-center gap-2.5 rounded-md px-1.5 py-1.5 text-left text-sm transition-colors hover:bg-[var(--color-secondary)]/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]"
                >
                  <motion.span
                    animate={task.done && !reduce ? { scale: [1, 0.82, 1] } : { scale: 1 }}
                    transition={{ duration: 0.3, ease: EASE_EXPO }}
                    className="flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border transition-colors"
                    style={{
                      borderColor: task.done ? "var(--color-success)" : "var(--color-border)",
                      backgroundColor: task.done ? "var(--color-success)" : "transparent",
                    }}
                  >
                    {task.done && (
                      <svg
                        viewBox="0 0 24 24"
                        className="h-3 w-3 text-white"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path className={reduce ? "" : "animate-draw-check"} d="M20 6 9 17l-5-5" />
                      </svg>
                    )}
                  </motion.span>
                  <span
                    className={
                      task.done
                        ? "text-[var(--color-muted-foreground)] line-through"
                        : "text-[var(--color-foreground)]"
                    }
                  >
                    {task.label}
                  </span>
                </button>
              </motion.li>
            ))}
          </ul>
        </div>

        {/* Leave request: tap to cancel / restore */}
        <button
          type="button"
          onClick={() => setLeaveCancelled((c) => !c)}
          aria-label={
            leaveCancelled
              ? "Leave request cancelled. Activate to restore."
              : "Leave request for June 12, under review. Activate to cancel."
          }
          className="flex w-full items-center justify-between rounded-lg border px-3.5 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2"
          style={{
            borderColor: leaveCancelled ? "var(--color-border)" : "var(--color-warning-border)",
            backgroundColor: leaveCancelled
              ? "var(--color-background)"
              : "var(--color-warning-surface)",
          }}
        >
          <span
            className={`text-sm font-medium ${leaveCancelled ? "text-[var(--color-muted-foreground)] line-through" : "text-[var(--color-foreground)]"}`}
          >
            Leave request · June 12
          </span>
          <span
            className="text-xs font-semibold"
            style={{
              color: leaveCancelled ? "var(--color-muted-foreground)" : "var(--color-warning-text)",
            }}
          >
            {leaveCancelled ? "Cancelled" : "Under review"}
          </span>
        </button>
      </div>
    </div>
  );
}

/* ── AnalyticsBoard ──────────────────────────────────────────────
 * The KPI tiles double as tabs: pick one and the trend line redraws for that
 * metric. The gauge holds the composite Performance Index. */
const SERIES = [
  {
    key: "attendance",
    label: "Attendance",
    value: 94,
    suffix: "%",
    decimals: 0,
    delta: "+13 pts",
    min: 60,
    max: 100,
    data: [78, 82, 80, 88, 85, 91],
  },
  {
    key: "productivity",
    label: "Productivity",
    value: 88,
    suffix: "%",
    decimals: 0,
    delta: "+18 pts",
    min: 60,
    max: 100,
    data: [70, 74, 79, 82, 84, 88],
  },
  {
    key: "hours",
    label: "Avg day",
    value: 8.4,
    suffix: "h",
    decimals: 1,
    delta: "+0.8h",
    min: 6,
    max: 10,
    data: [7.6, 7.8, 8, 8.1, 8.2, 8.4],
  },
] as const;

export function AnalyticsBoard() {
  const [ref, started] = useStartTrigger();
  const [active, setActive] = useState<(typeof SERIES)[number]["key"]>("attendance");
  const series = SERIES.find((s) => s.key === active) ?? SERIES[0];

  return (
    <div
      ref={ref}
      className="glass-strong grid gap-4 rounded-2xl p-5 sm:p-6 lg:grid-cols-[auto_1fr]"
    >
      {/* Gauge */}
      <div className="flex flex-col items-center justify-center rounded-xl bg-[var(--color-background)] px-6 py-5">
        <Gauge
          value={87}
          start={started}
          size={150}
          stroke={12}
          label="Index"
          caption="Performance Index of 87 out of 100"
        />
        <p className="mt-3 max-w-[12rem] text-center text-xs text-[var(--color-muted-foreground)]">
          Attendance and productivity, scored into one defensible number.
        </p>
      </div>

      {/* Trend + KPI tabs */}
      <div className="flex flex-col justify-between gap-4">
        <div>
          <div className="mb-2 flex items-baseline justify-between">
            <p className="text-sm font-semibold text-[var(--color-foreground)]">
              {series.label}, last 6 months
            </p>
            <span className="text-xs font-semibold text-[var(--color-success-text)]">
              {series.delta}
            </span>
          </div>
          {/* key on active so the line redraws when the metric changes */}
          <TrendChart
            key={active}
            data={[...series.data]}
            labels={["Jan", "Feb", "Mar", "Apr", "May", "Jun"]}
            start={started}
            min={series.min}
            max={series.max}
            height={128}
          />
        </div>
        <div role="tablist" aria-label="Trend metric" className="grid grid-cols-3 gap-3">
          {SERIES.map((s) => {
            const selected = s.key === active;
            return (
              <button
                key={s.key}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActive(s.key)}
                className={cn(
                  "rounded-lg border px-3 py-2.5 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2",
                  selected
                    ? "border-[var(--color-primary-border)] bg-[var(--color-primary-muted)] shadow-[0_6px_18px_rgb(10_31_61_/_0.08)]"
                    : "border-[var(--color-border)] bg-[var(--color-background)] hover:border-[var(--color-primary-border)] hover:-translate-y-0.5",
                )}
              >
                <p className="text-xl font-bold leading-none text-[var(--color-foreground)]">
                  <CountUp
                    value={s.value}
                    start={started}
                    suffix={s.suffix}
                    decimals={s.decimals}
                  />
                </p>
                <p
                  className={cn(
                    "mt-1 text-[11px] font-medium",
                    selected
                      ? "text-[var(--color-primary-text)]"
                      : "text-[var(--color-muted-foreground)]",
                  )}
                >
                  {s.label}
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
