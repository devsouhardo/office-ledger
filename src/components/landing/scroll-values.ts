"use client";

/**
 * Shared scroll motion values, split out from scroll-engine.tsx so consumers
 * (marquee, shader) can read them without statically pulling in Lenis — that
 * import only needs to live in the dynamically-loaded ScrollEngine component.
 */

import { motionValue } from "framer-motion";

export const scrollProgress = motionValue(0);
export const scrollVelocity = motionValue(0);
