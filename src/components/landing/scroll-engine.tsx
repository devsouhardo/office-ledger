"use client";

/**
 * The scroll engine for the landing page.
 *
 * Owns the Lenis smooth-scroll instance and publishes two shared motion values
 * any component can react to:
 *   - scrollProgress : 0..1 document scroll progress
 *   - scrollVelocity : normalized signed scroll speed (~[-1, 1]), + when down
 *
 * They are module-level `motionValue`s (not hooks), so a marquee, the shader,
 * or any widget can `useTransform(scrollVelocity, ...)` without prop-drilling.
 * Renders the thin top progress bar. Under reduced motion, Lenis is skipped and
 * progress is read from native scroll so the bar still tracks.
 */

import { motion, motionValue, useSpring } from "framer-motion";
import Lenis from "lenis";
import { useEffect } from "react";
import { useReducedMotion } from "@/lib/use-reduced-motion";

export const scrollProgress = motionValue(0);
export const scrollVelocity = motionValue(0);

export function ScrollEngine() {
  const reduce = useReducedMotion();

  useEffect(() => {
    // While the page is actively scrolling, flag <html data-scrolling>. CSS uses
    // it to drop backdrop-filter on glass surfaces for the duration of the
    // scroll: a moving backdrop-filtered panel forces the compositor to
    // re-rasterize its blurred backdrop every single frame (the real hero scroll
    // jank). The blur returns ~140ms after motion settles, so it's only ever
    // absent mid-scroll where it's imperceptible.
    const root = document.documentElement;
    let idle: ReturnType<typeof setTimeout>;
    const markScrolling = () => {
      if (root.dataset.scrolling !== "1") root.dataset.scrolling = "1";
      clearTimeout(idle);
      idle = setTimeout(() => {
        delete root.dataset.scrolling;
      }, 140);
    };

    if (reduce) {
      const onScroll = () => {
        markScrolling();
        const el = document.documentElement;
        const max = el.scrollHeight - el.clientHeight;
        scrollProgress.set(max > 0 ? el.scrollTop / max : 0);
      };
      onScroll();
      window.addEventListener("scroll", onScroll, { passive: true });
      return () => {
        clearTimeout(idle);
        delete root.dataset.scrolling;
        window.removeEventListener("scroll", onScroll);
      };
    }

    const lenis = new Lenis({
      duration: 1.05,
      easing: (t) => Math.min(1, 1.001 - 2 ** (-10 * t)),
    });

    const onScroll = (e: { progress: number; velocity: number }) => {
      markScrolling();
      scrollProgress.set(e.progress);
      scrollVelocity.set(Math.max(-1, Math.min(1, e.velocity / 22)));
    };
    lenis.on("scroll", onScroll);

    let raf = requestAnimationFrame(function loop(time) {
      lenis.raf(time);
      raf = requestAnimationFrame(loop);
    });

    return () => {
      clearTimeout(idle);
      delete root.dataset.scrolling;
      cancelAnimationFrame(raf);
      lenis.off("scroll", onScroll);
      lenis.destroy();
    };
  }, [reduce]);

  const scaleX = useSpring(scrollProgress, { stiffness: 120, damping: 26, mass: 0.3 });

  return (
    <motion.div
      aria-hidden="true"
      style={{ scaleX }}
      className="fixed inset-x-0 top-0 z-50 h-[3px] origin-left bg-[linear-gradient(90deg,var(--color-office-blue),var(--color-office-purple))]"
    />
  );
}
