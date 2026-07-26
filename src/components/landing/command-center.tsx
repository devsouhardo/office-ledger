"use client";

/**
 * The hero centerpiece: a faithful, light-surfaced recreation of the Office
 * Ledger dashboard, framed as an app window floating in the navy hero.
 *
 * Interactive:
 *  - a Manager / Employee toggle (sliding pill) swaps the whole view
 *  - the manager view runs a live check-in ticker: every few seconds a new
 *    arrival lands, the "Present" count rises, and the tile rings
 *  - metric tiles lift on hover; ledger rows highlight on hover
 *
 * When `booted` flips true the interior comes alive (counts up, rows stamp,
 * gauge sweeps, a queued exception resolves). Everything has a static resting
 * state, so the panel is legible with no JS and lands fully-populated under
 * prefers-reduced-motion.
 */

import { AnimatePresence, motion, useInView } from "framer-motion";
import {
  CalendarOff,
  CheckCircle2,
  Clock3,
  Laptop,
  ListChecks,
  Timer,
  UserCheck,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { cn } from "@/lib/utils";
import { CountUp, EASE_EXPO, Gauge, type LedgerStatus, LiveDot, StatusBadge } from "./primitives";

type Role = "manager" | "employee";

export function CommandCenter({ booted }: { booted: boolean }) {
  const [role, setRole] = useState<Role>("manager");

  return (
    // Opaque window (not glass): a faithful app-window recreation reads as
    // opaque, and — critically — an opaque surface can never reveal the navy
    // hero behind it. A backdrop-filter panel flashes its filter region black
    // for one frame when a child layer is promoted (the role swap below), which
    // showed through the entering view's opacity:0 frame as a black flicker.
    // Opaque kills that at the source and drops a wasted full-time blur layer.
    <div className="relative overflow-hidden rounded-2xl border border-[color-mix(in_srgb,#ffffff_70%,transparent)] bg-[var(--color-card)] shadow-[0_18px_50px_rgb(10_31_61_/_0.12),inset_0_1px_0_rgb(255_255_255_/_0.85)]">
      {/* Window chrome */}
      <div className="flex items-center gap-3 bg-[var(--color-office-navy)] px-4 py-2.5">
        <div className="flex items-center gap-2" aria-hidden="true">
          <span className="h-3 w-3 rounded-full bg-[#ff5f57] shadow-[inset_0_0_0_0.5px_rgb(0_0_0_/_0.18)]" />
          <span className="h-3 w-3 rounded-full bg-[#febc2e] shadow-[inset_0_0_0_0.5px_rgb(0_0_0_/_0.18)]" />
          <span className="h-3 w-3 rounded-full bg-[#28c840] shadow-[inset_0_0_0_0.5px_rgb(0_0_0_/_0.18)]" />
        </div>
        <span className="hidden text-xs font-semibold text-white/90 sm:inline">Office Ledger</span>

        <div className="ml-auto flex items-center gap-2.5">
          <div
            role="tablist"
            aria-label="Dashboard view"
            className="flex rounded-full bg-white/10 p-0.5 text-[11px] font-semibold"
          >
            {(["manager", "employee"] as const).map((r) => (
              <button
                key={r}
                type="button"
                role="tab"
                aria-selected={role === r}
                onClick={() => setRole(r)}
                className={cn(
                  "relative rounded-full px-2.5 py-1 capitalize transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60",
                  role === r ? "text-[var(--color-office-navy)]" : "text-white/70 hover:text-white",
                )}
              >
                {role === r && (
                  <motion.span
                    layoutId="cc-role-pill"
                    className="absolute inset-0 rounded-full bg-white"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  />
                )}
                <span className="relative">{r}</span>
              </button>
            ))}
          </div>
          <LiveDot />
        </div>
      </div>

      {/* Body */}
      <div className="p-3 sm:p-4">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={role}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22, ease: EASE_EXPO }}
          >
            {role === "manager" ? (
              <ManagerView booted={booted} />
            ) : (
              <EmployeeView booted={booted} />
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

/* ── Shared tile ─────────────────────────────────────────────── */
function MetricTile({
  icon: Icon,
  label,
  value,
  tint,
  surface,
  index,
  booted,
  decimals = 0,
  live = false,
}: {
  icon: typeof UserCheck;
  label: string;
  value: number;
  tint: string;
  surface: string;
  index: number;
  booted: boolean;
  decimals?: number;
  live?: boolean;
}) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10 }}
      animate={booted ? { opacity: 1, y: 0 } : undefined}
      whileHover={reduce ? undefined : { y: -3 }}
      transition={{ duration: 0.4, ease: EASE_EXPO, delay: reduce ? 0 : 0.15 + index * 0.06 }}
      className="relative rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-2.5 transition-shadow duration-200 hover:shadow-[0_8px_20px_rgb(10_31_61_/_0.08)]"
    >
      {/* Live ring: re-mounts on each value change to replay the flash */}
      {live && (
        <span
          key={value}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-lg animate-tick-flash"
        />
      )}
      <span
        className="inline-flex h-6 w-6 items-center justify-center rounded-md"
        style={{ backgroundColor: surface, color: tint }}
      >
        <Icon className="h-3.5 w-3.5" />
      </span>
      <p className="mt-2 text-xl font-bold leading-none text-[var(--color-foreground)]">
        <CountUp value={value} start={booted} duration={1.1} decimals={decimals} />
      </p>
      <p className="mt-1 text-[11px] font-medium text-[var(--color-muted-foreground)]">{label}</p>
    </motion.div>
  );
}

/* ── Manager view ────────────────────────────────────────────── */
const LEDGER: {
  initials: string;
  name: string;
  team: string;
  time: string;
  status: LedgerStatus;
}[] = [
  { initials: "AT", name: "Ava Thompson", team: "Design", time: "9:02", status: "present" },
  { initials: "MR", name: "Marcus Reed", team: "Sales", time: "9:11", status: "remote" },
  { initials: "LO", name: "Lena Ortiz", team: "Support", time: "9:34", status: "late" },
  { initials: "PN", name: "Priya Nair", team: "Finance", time: "·", status: "on_leave" },
  { initials: "SO", name: "Sam Okafor", team: "Engineering", time: "8:58", status: "present" },
];

function ManagerView({ booted }: { booted: boolean }) {
  const reduce = useReducedMotion();
  const [present, setPresent] = useState(38);
  const dir = useRef(1);
  const rootRef = useRef<HTMLDivElement>(null);
  const live = useInView(rootRef, { margin: "0px" as never });

  // Live check-in ticker: people keep arriving. Paused under reduced motion,
  // when the hero is scrolled out of view, and when the tab is hidden.
  useEffect(() => {
    if (!booted || reduce || !live) return;
    const id = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      setPresent((p) => {
        let next = p + dir.current;
        if (next >= 46) {
          next = 46;
          dir.current = -1;
        } else if (next <= 38) {
          next = 38;
          dir.current = 1;
        }
        return next;
      });
    }, 4200);
    return () => clearInterval(id);
  }, [booted, reduce, live]);

  return (
    <div ref={rootRef} className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <MetricTile
          icon={UserCheck}
          label="Present"
          value={present}
          tint="var(--color-success-text)"
          surface="var(--color-success-surface)"
          index={0}
          booted={booted}
          live
        />
        <MetricTile
          icon={Laptop}
          label="Remote"
          value={12}
          tint="var(--color-info-text)"
          surface="var(--color-info-surface)"
          index={1}
          booted={booted}
        />
        <MetricTile
          icon={Clock3}
          label="Late"
          value={3}
          tint="var(--color-caution-text)"
          surface="var(--color-caution-surface)"
          index={2}
          booted={booted}
        />
        <MetricTile
          icon={CalendarOff}
          label="On leave"
          value={5}
          tint="var(--color-warning-text)"
          surface="var(--color-warning-surface)"
          index={3}
          booted={booted}
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-[1.5fr_1fr]">
        {/* Attendance ledger */}
        <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-semibold text-[var(--color-foreground)]">
              Today&apos;s attendance
            </p>
            <p className="text-[11px] text-[var(--color-muted-foreground)]">58 in workspace</p>
          </div>
          <ul className="space-y-0.5">
            {LEDGER.map((row, i) => (
              <motion.li
                key={row.name}
                initial={reduce ? { opacity: 0 } : { opacity: 0, x: -8 }}
                animate={booted ? { opacity: 1, x: 0 } : undefined}
                transition={{ duration: 0.4, ease: EASE_EXPO, delay: reduce ? 0 : 0.45 + i * 0.09 }}
                className="flex items-center gap-2.5 rounded-md px-1.5 py-1.5 transition-colors duration-150 hover:bg-[var(--color-secondary)]/50"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--color-secondary)] text-[10px] font-bold text-[var(--color-office-navy)]">
                  {row.initials}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium text-[var(--color-foreground)]">
                    {row.name}
                  </span>
                  <span className="block truncate text-[10px] text-[var(--color-muted-foreground)]">
                    {row.team}
                  </span>
                </span>
                <span className="hidden text-[11px] tabular-nums text-[var(--color-muted-foreground)] sm:inline">
                  {row.time}
                </span>
                <StatusBadge status={row.status} pulse={row.status === "late"} />
              </motion.li>
            ))}
          </ul>
        </div>

        {/* Index + action queue */}
        <div className="space-y-3">
          <div className="flex flex-col items-center rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-3">
            <p className="mb-1 self-start text-xs font-semibold text-[var(--color-foreground)]">
              Performance Index
            </p>
            <Gauge
              value={87}
              start={booted}
              size={112}
              stroke={9}
              label="Index"
              caption="Team performance index of 87 out of 100"
            />
          </div>
          <ActionQueue booted={booted} />
        </div>
      </div>
    </div>
  );
}

/* ── ActionQueue ─────────────────────────────────────────────
 * Three queued exceptions. The first resolves from "Needs review" to
 * "Approved" a beat after boot, with a drawn check. */
function ActionQueue({ booted }: { booted: boolean }) {
  const reduce = useReducedMotion();
  const [resolved, setResolved] = useState(false);

  useEffect(() => {
    if (!booted) return;
    if (reduce) {
      setResolved(true);
      return;
    }
    const t = setTimeout(() => setResolved(true), 1800);
    return () => clearTimeout(t);
  }, [booted, reduce]);

  return (
    <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-3">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-semibold text-[var(--color-foreground)]">Action queue</p>
        <span className="text-[11px] font-semibold text-[var(--color-primary-text)]">
          <CountUp value={resolved ? 2 : 3} start={booted} duration={0.4} /> open
        </span>
      </div>
      <ul className="space-y-1.5 text-[11px]">
        <li
          className="flex items-center justify-between gap-2 rounded-md border px-2 py-1.5 transition-colors duration-500"
          style={{
            borderColor: resolved ? "var(--color-success-border)" : "var(--color-caution-border)",
            backgroundColor: resolved
              ? "var(--color-success-surface)"
              : "var(--color-caution-surface)",
          }}
        >
          <span className="font-medium text-[var(--color-foreground)]">Late arrival · Lena</span>
          {resolved ? (
            <span className="inline-flex items-center gap-1 font-semibold text-[var(--color-success-text)]">
              <svg
                viewBox="0 0 24 24"
                className="h-3.5 w-3.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path className="animate-draw-check" d="M20 6 9 17l-5-5" />
              </svg>
              Approved
            </span>
          ) : (
            <span className="font-semibold text-[var(--color-caution-text)]">Needs review</span>
          )}
        </li>
        <li className="flex items-center justify-between gap-2 rounded-md border border-[var(--color-warning-border)] bg-[var(--color-warning-surface)] px-2 py-1.5">
          <span className="font-medium text-[var(--color-foreground)]">
            Remote request · Marcus
          </span>
          <span className="font-semibold text-[var(--color-warning-text)]">Pending</span>
        </li>
        <li className="flex items-center justify-between gap-2 rounded-md border border-[var(--color-border)] bg-[var(--color-background)] px-2 py-1.5">
          <span className="font-medium text-[var(--color-foreground)]">Leave · Priya</span>
          <span className="text-[var(--color-muted-foreground)]">2 days</span>
        </li>
      </ul>
    </div>
  );
}

/* ── Employee view ───────────────────────────────────────────── */
const EMP_TASKS = [
  { label: "Submit Q2 expense report", done: true },
  { label: "Review onboarding doc", done: true },
  { label: "Prep standup notes", done: false },
];

function EmployeeView({ booted }: { booted: boolean }) {
  const reduce = useReducedMotion();
  return (
    <div className="space-y-3">
      {/* Check-in confirmation */}
      <div className="flex items-center justify-between rounded-lg border border-[var(--color-success-border)] bg-[var(--color-success-surface)] px-3.5 py-3">
        <div className="flex items-center gap-2.5">
          <CheckCircle2 className="h-5 w-5 text-[var(--color-success-text)]" />
          <div>
            <p className="text-sm font-semibold text-[var(--color-foreground)]">Checked in</p>
            <p className="text-[11px] text-[var(--color-muted-foreground)]">Office · 9:08 AM</p>
          </div>
        </div>
        <span className="rounded-full bg-[var(--color-card)] px-2.5 py-1 text-xs font-semibold text-[var(--color-success-text)]">
          Present
        </span>
      </div>

      {/* This month */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <MetricTile
          icon={UserCheck}
          label="Present days"
          value={18}
          tint="var(--color-success-text)"
          surface="var(--color-success-surface)"
          index={0}
          booted={booted}
        />
        <MetricTile
          icon={Clock3}
          label="Late"
          value={1}
          tint="var(--color-caution-text)"
          surface="var(--color-caution-surface)"
          index={1}
          booted={booted}
        />
        <MetricTile
          icon={CalendarOff}
          label="Leave"
          value={2}
          tint="var(--color-warning-text)"
          surface="var(--color-warning-surface)"
          index={2}
          booted={booted}
        />
        <MetricTile
          icon={Timer}
          label="Hours"
          value={142}
          tint="var(--color-info-text)"
          surface="var(--color-info-surface)"
          index={3}
          booted={booted}
        />
      </div>

      <div className="grid gap-3 lg:grid-cols-[1.5fr_1fr]">
        {/* Tasks */}
        <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--color-foreground)]">
              <ListChecks className="h-3.5 w-3.5 text-[var(--color-primary-text)]" />
              Today&apos;s tasks
            </p>
            <span className="text-[11px] text-[var(--color-muted-foreground)]">
              <CountUp value={2} start={booted} duration={0.6} /> of 3 done
            </span>
          </div>
          <ul className="space-y-1.5">
            {EMP_TASKS.map((task, i) => (
              <motion.li
                key={task.label}
                initial={reduce ? { opacity: 0 } : { opacity: 0, x: -6 }}
                animate={booted ? { opacity: 1, x: 0 } : undefined}
                transition={{ duration: 0.35, ease: EASE_EXPO, delay: reduce ? 0 : 0.2 + i * 0.1 }}
                className="flex items-center gap-2.5 text-xs"
              >
                <span
                  className="flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border"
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
                      <path d="M20 6 9 17l-5-5" />
                    </svg>
                  )}
                </span>
                <span
                  className={
                    task.done
                      ? "text-[var(--color-muted-foreground)] line-through"
                      : "text-[var(--color-foreground)]"
                  }
                >
                  {task.label}
                </span>
              </motion.li>
            ))}
          </ul>
        </div>

        {/* Personal index + leave */}
        <div className="space-y-3">
          <div className="flex flex-col items-center rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-3">
            <p className="mb-1 self-start text-xs font-semibold text-[var(--color-foreground)]">
              My index
            </p>
            <Gauge
              value={91}
              start={booted}
              size={112}
              stroke={9}
              label="Index"
              caption="Your performance index of 91 out of 100"
            />
          </div>
          <div className="flex items-center justify-between rounded-lg border border-[var(--color-warning-border)] bg-[var(--color-warning-surface)] px-3 py-2.5 text-[11px]">
            <span className="font-medium text-[var(--color-foreground)]">Leave · June 12</span>
            <span className="font-semibold text-[var(--color-warning-text)]">Under review</span>
          </div>
        </div>
      </div>
    </div>
  );
}
