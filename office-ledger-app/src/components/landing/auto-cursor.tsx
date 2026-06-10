"use client";

/**
 * A synthetic cursor that drives a self-contained demo: it glides between
 * scripted points (percentages of the demo box), "clicks" with a ripple, and
 * fires each step's onClick to advance the demo's own state, then loops.
 *
 * Under reduced motion (or when `active` is false) it renders nothing and runs
 * no script, so the demo must look correct in its resting state on its own.
 */

import { useEffect, useState } from "react";
import { animate, motion, useMotionTemplate, useMotionValue, useReducedMotion } from "framer-motion";
import { MousePointer2 } from "lucide-react";
import { EASE_EXPO } from "./primitives";

export type CursorStep = { x: number; y: number; hold?: number; onClick?: () => void; travel?: number };

export function AutoCursor({ steps, active = true }: { steps: CursorStep[]; active?: boolean }) {
  const reduce = useReducedMotion();
  const x = useMotionValue(steps[0]?.x ?? 50);
  const y = useMotionValue(steps[0]?.y ?? 70);
  const [clicking, setClicking] = useState(false);
  const left = useMotionTemplate`${x}%`;
  const top = useMotionTemplate`${y}%`;

  useEffect(() => {
    if (reduce || !active || steps.length === 0) return;
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const sleep = (ms: number) => new Promise<void>((res) => timers.push(setTimeout(res, ms)));

    (async () => {
      // small settle before the first move
      await sleep(700);
      let i = 0;
      while (!cancelled) {
        const step = steps[i % steps.length];
        const ax = animate(x, step.x, { duration: (step.travel ?? 900) / 1000, ease: EASE_EXPO });
        const ay = animate(y, step.y, { duration: (step.travel ?? 900) / 1000, ease: EASE_EXPO });
        await Promise.all([ax.finished, ay.finished]).catch(() => {});
        if (cancelled) break;
        setClicking(true);
        step.onClick?.();
        await sleep(180);
        if (cancelled) break;
        setClicking(false);
        await sleep(step.hold ?? 1500);
        i += 1;
      }
    })();

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduce, active, steps.length]);

  if (reduce || !active) return null;

  return (
    <motion.div style={{ left, top }} className="pointer-events-none absolute z-30" aria-hidden="true">
      <motion.span
        animate={{ scale: clicking ? 0.82 : 1 }}
        transition={{ duration: 0.18, ease: EASE_EXPO }}
        className="relative block"
      >
        <MousePointer2 className="h-5 w-5 -translate-x-0.5 -translate-y-0.5 fill-white text-[var(--color-office-navy)] drop-shadow-[0_2px_6px_rgb(10_31_61_/_0.45)]" />
        {clicking && (
          <motion.span
            initial={{ scale: 0, opacity: 0.6 }}
            animate={{ scale: 2.4, opacity: 0 }}
            transition={{ duration: 0.5, ease: EASE_EXPO }}
            className="absolute left-0 top-0 h-5 w-5 rounded-full bg-[var(--color-office-blue)]/40"
          />
        )}
      </motion.span>
    </motion.div>
  );
}
