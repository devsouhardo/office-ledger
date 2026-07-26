"use client";

/**
 * Features wall: a glass bento where every card runs a self-contained, looping
 * demo of a real feature, so the section is never just text. Heavy demos gate
 * on scroll-into-view; all have a sensible resting state for reduced motion.
 */

import { AnimatePresence, motion, useInView } from "framer-motion";
import { Bell, CalendarDays, Check, FileText, ListChecks } from "lucide-react";
import { useEffect, useState } from "react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { AutoCursor } from "./auto-cursor";
import { DemoTag, EASE_EXPO, Reveal, useStartTrigger } from "./primitives";

export function FeatureWall() {
  return (
    <section className="relative overflow-hidden border-b border-white/40 px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
      <div className="relative mx-auto max-w-6xl">
        <Reveal className="mb-12 max-w-2xl">
          <DemoTag className="mb-4" />
          <h2 className="text-balance text-3xl font-bold tracking-tight text-[var(--color-foreground)] sm:text-4xl">
            Every part of the workday, already moving.
          </h2>
          <p className="mt-4 text-pretty text-lg text-[var(--color-muted-foreground)]">
            Notices, approvals, end-of-day summaries, and the calendar all run in the same record.
            Here is each one, live.
          </p>
        </Reveal>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Reveal className="sm:col-span-1">
            <NotificationsDemo />
          </Reveal>
          <Reveal delay={0.08} className="sm:col-span-2">
            <LeaveApprovalDemo />
          </Reveal>
          <Reveal delay={0.08} className="sm:col-span-2">
            <EodTypingDemo />
          </Reveal>
          <Reveal className="sm:col-span-1">
            <CalendarDemo />
          </Reveal>
        </div>
      </div>
    </section>
  );
}

function CardShell({
  icon: Icon,
  label,
  children,
  className = "",
}: {
  icon: typeof Bell;
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`glass-strong flex h-full flex-col rounded-2xl p-5 ${className}`}>
      <div className="mb-4 flex items-center gap-2">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--color-primary-muted)] text-[var(--color-primary-text)]">
          <Icon className="h-4 w-4" />
        </span>
        <span className="text-sm font-semibold text-[var(--color-foreground)]">{label}</span>
      </div>
      {children}
    </div>
  );
}

/* ── Notifications: a toast pops on a loop ───────────────────── */
const TOASTS = [
  {
    title: "Late arrival approved",
    meta: "Lena Ortiz · just now",
    tone: "var(--color-success-text)",
  },
  { title: "All-hands at 3:00 PM", meta: "Notice · published", tone: "var(--color-primary-text)" },
  { title: "Marcus checked in", meta: "Remote · 9:11 AM", tone: "var(--color-info-text)" },
];

function NotificationsDemo() {
  const [ref, started] = useStartTrigger();
  const live = useInView(ref, { margin: "60px" as never });
  const reduce = useReducedMotion();
  const [i, setI] = useState(0);

  useEffect(() => {
    if (!started || reduce || !live) return; // pause cycling when scrolled away
    const id = setInterval(() => setI((v) => (v + 1) % TOASTS.length), 2600);
    return () => clearInterval(id);
  }, [started, reduce, live]);

  const t = TOASTS[i];
  return (
    <div ref={ref}>
      <CardShell icon={Bell} label="Notifications">
        <div className="relative flex min-h-[7.5rem] flex-1 items-center justify-center">
          <AnimatePresence mode="wait">
            <motion.div
              key={i}
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -8, scale: 0.98 }}
              transition={{ duration: 0.4, ease: EASE_EXPO }}
              className="w-full rounded-xl border border-[var(--color-border)] bg-[var(--color-card)] p-3 shadow-[0_10px_28px_rgb(10_31_61_/_0.10)]"
            >
              <div className="flex items-start gap-2.5">
                <span className="relative mt-0.5 flex h-2 w-2">
                  <span
                    className="absolute inline-flex h-full w-full rounded-full opacity-60 motion-safe:animate-ping"
                    style={{ backgroundColor: t.tone }}
                  />
                  <span
                    className="relative inline-flex h-2 w-2 rounded-full"
                    style={{ backgroundColor: t.tone }}
                  />
                </span>
                <div>
                  <p className="text-sm font-semibold text-[var(--color-foreground)]">{t.title}</p>
                  <p className="mt-0.5 text-xs text-[var(--color-muted-foreground)]">{t.meta}</p>
                </div>
              </div>
            </motion.div>
          </AnimatePresence>
        </div>
      </CardShell>
    </div>
  );
}

/* ── Leave approval: the synthetic cursor approves on a loop ──── */
function LeaveApprovalDemo() {
  const [ref, started] = useStartTrigger();
  const live = useInView(ref, { margin: "60px" as never });
  const [approved, setApproved] = useState(false);

  const steps = [
    { x: 84, y: 70, hold: 1700, onClick: () => setApproved(true) },
    { x: 22, y: 36, hold: 1500, onClick: () => setApproved(false) },
  ];

  return (
    <div ref={ref}>
      <CardShell icon={ListChecks} label="Leave approvals">
        <div className="relative flex flex-1 flex-col justify-center">
          <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-card)] p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--color-secondary)] text-xs font-bold text-[var(--color-office-navy)]">
                  PN
                </span>
                <div>
                  <p className="text-sm font-semibold text-[var(--color-foreground)]">Priya Nair</p>
                  <p className="text-xs text-[var(--color-muted-foreground)]">
                    Annual leave · June 12 to 13 · 2 days
                  </p>
                </div>
              </div>
              <AnimatePresence mode="wait" initial={false}>
                {approved ? (
                  <motion.span
                    key="done"
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[var(--color-success-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--color-success-text)]"
                  >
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
                    Approved
                  </motion.span>
                ) : (
                  <motion.div
                    key="actions"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="flex items-center gap-2"
                  >
                    <span className="rounded-lg border border-[var(--color-border)] px-3 py-1.5 text-xs font-semibold text-[var(--color-muted-foreground)]">
                      Decline
                    </span>
                    <span className="rounded-lg bg-[var(--color-primary-solid)] px-3 py-1.5 text-xs font-semibold text-white">
                      Approve
                    </span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
          <AutoCursor steps={steps} active={started && live} />
        </div>
      </CardShell>
    </div>
  );
}

/* ── EOD summary: text types itself ──────────────────────────── */
const EOD_TEXT =
  "Shipped the payroll export, cleared the approvals queue, and prepped tomorrow's standup.";

function EodTypingDemo() {
  const [ref, started] = useStartTrigger();
  const reduce = useReducedMotion();
  const [n, setN] = useState(0);

  useEffect(() => {
    if (!started) return;
    if (reduce) {
      setN(EOD_TEXT.length);
      return;
    }
    let i = 0;
    setN(0);
    const id = setInterval(() => {
      i += 1;
      setN(i);
      if (i >= EOD_TEXT.length) {
        clearInterval(id);
      }
    }, 38);
    return () => clearInterval(id);
  }, [started, reduce]);

  const done = n >= EOD_TEXT.length;
  return (
    <div ref={ref}>
      <CardShell icon={FileText} label="End-of-day summary">
        <div className="flex flex-1 flex-col">
          <div className="flex-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-card)] p-4">
            <p className="text-sm leading-relaxed text-[var(--color-foreground)]">
              {EOD_TEXT.slice(0, n)}
              {!reduce && !done && (
                <span className="animate-caret ml-0.5 inline-block h-4 w-0.5 -translate-y-0.5 bg-[var(--color-office-blue)] align-middle" />
              )}
            </p>
          </div>
          <div className="mt-3 flex items-center justify-between">
            <span className="text-xs text-[var(--color-muted-foreground)]">
              {done ? "Saved to your record" : "Typing…"}
            </span>
            <span
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white transition-colors duration-300"
              style={{
                backgroundColor: done ? "var(--color-success)" : "var(--color-primary-solid)",
              }}
            >
              {done && <Check className="h-3.5 w-3.5" />}
              {done ? "Submitted" : "Submit"}
            </span>
          </div>
        </div>
      </CardShell>
    </div>
  );
}

/* ── Calendar: a holiday gets marked on a loop ───────────────── */
function CalendarDemo() {
  const [ref, started] = useStartTrigger();
  const live = useInView(ref, { margin: "60px" as never });
  const reduce = useReducedMotion();
  const [marked, setMarked] = useState(false);
  const holiday = 18;
  const today = 9;

  useEffect(() => {
    if (!started || reduce || !live) return; // pause toggling when off-screen
    const id = setInterval(() => setMarked((m) => !m), 2400);
    return () => clearInterval(id);
  }, [started, reduce, live]);

  return (
    <div ref={ref}>
      <CardShell icon={CalendarDays} label="Office calendar">
        <div className="flex flex-1 flex-col justify-center">
          <div className="grid grid-cols-7 gap-1.5">
            {Array.from({ length: 28 }).map((_, i) => {
              const day = i + 1;
              const isHoliday = day === holiday && (marked || reduce);
              const isToday = day === today;
              return (
                <div
                  key={day}
                  className="relative flex aspect-square items-center justify-center rounded-md text-[10px] font-medium transition-colors duration-300"
                  style={{
                    backgroundColor: isHoliday
                      ? "var(--color-warning-surface)"
                      : isToday
                        ? "var(--color-primary-muted)"
                        : "var(--color-secondary)",
                    color: isHoliday
                      ? "var(--color-warning-text)"
                      : isToday
                        ? "var(--color-primary-text)"
                        : "var(--color-muted-foreground)",
                  }}
                >
                  {day}
                  {isHoliday && (
                    <motion.span
                      layoutId="cal-marker"
                      className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[var(--color-warning)]"
                    />
                  )}
                </div>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-[var(--color-muted-foreground)]">
            {marked || reduce
              ? "June 18 marked as an office holiday"
              : "Tap any day to set a holiday"}
          </p>
        </div>
      </CardShell>
    </div>
  );
}
