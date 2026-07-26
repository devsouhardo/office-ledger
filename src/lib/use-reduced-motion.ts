"use client";

import { useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/**
 * Reduced-motion preference, hydration-safe.
 *
 * framer-motion's own useReducedMotion returns `null` during SSR but reads the
 * real matchMedia value on the client's first render — so any component that
 * branches its markup on it mismatches during hydration for reduced-motion
 * users. useSyncExternalStore is built for exactly this: it renders the server
 * snapshot (false) on hydration to match the SSR HTML, then re-renders with the
 * live value on the next tick. Drop-in replacement for framer-motion's hook.
 */
export function useReducedMotion() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => false,
  );
}
