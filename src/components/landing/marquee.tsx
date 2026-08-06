"use client";

/**
 * Velocity-reactive marquee band: text scrolls horizontally on its own, speeds
 * up and reverses with scroll direction, and skews with scroll velocity (the
 * signature Lenis / locomotive effect). Pixel-measured wrap keeps it seamless
 * at any width. Under reduced motion it renders as a static, centered band.
 */

import {
  motion,
  useAnimationFrame,
  useInView,
  useMotionValue,
  useSpring,
  useTransform,
  wrap,
} from "framer-motion";
import { useEffect, useRef } from "react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { scrollVelocity } from "./scroll-values";

export function Marquee({ items, baseSpeed = 36 }: { items: string[]; baseSpeed?: number }) {
  const reduce = useReducedMotion();
  const baseX = useMotionValue(0);
  const groupRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const widthRef = useRef(0);
  // Live (not once): pause the per-frame loop when the band is off-screen.
  const inView = useInView(containerRef, { margin: "120px" as never });

  const velocity = useSpring(scrollVelocity, { stiffness: 280, damping: 42, mass: 0.4 });
  const skewX = useTransform(velocity, [-1, 1], [7, -7]);

  useEffect(() => {
    const measure = () => {
      if (groupRef.current) widthRef.current = groupRef.current.offsetWidth;
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (groupRef.current) ro.observe(groupRef.current);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);

  useAnimationFrame((_, delta) => {
    if (reduce || !inView || !widthRef.current) return;
    const dt = delta / 1000;
    // Constant leftward drift, accelerated (and briefly reversed) by scroll velocity.
    const move = -(baseSpeed + velocity.get() * 520) * dt;
    baseX.set(wrap(-widthRef.current, 0, baseX.get() + move));
  });

  if (reduce) {
    return (
      <div className="overflow-hidden border-y border-white/10 bg-[var(--color-office-navy)] py-4">
        <div className="flex justify-center gap-6 px-4 text-sm font-semibold uppercase tracking-[0.16em] text-white/70">
          {items.map((item) => (
            <span key={item}>{item}</span>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="relative overflow-hidden border-y border-white/10 bg-[var(--color-office-navy)] py-4"
    >
      {/* edge fades */}
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-24 bg-[linear-gradient(90deg,var(--color-office-navy),transparent)]" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-24 bg-[linear-gradient(270deg,var(--color-office-navy),transparent)]" />
      <motion.div style={{ x: baseX, skewX }} className="flex w-max will-change-transform">
        {[0, 1].map((copy) => (
          <div
            key={copy}
            ref={copy === 0 ? groupRef : undefined}
            aria-hidden={copy === 1}
            className="flex shrink-0"
          >
            {items.map((item, i) => (
              <span
                key={`${copy}-${item}`}
                className="flex items-center gap-6 pr-6 text-2xl font-semibold tracking-tight text-white/85 sm:text-3xl"
              >
                {item}
                <span
                  className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--color-office-blue)]"
                  aria-hidden="true"
                />
                {i === items.length - 1 ? <span className="pr-6" /> : null}
              </span>
            ))}
          </div>
        ))}
      </motion.div>
    </div>
  );
}
