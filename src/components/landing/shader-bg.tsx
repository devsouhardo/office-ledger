"use client";

/**
 * WebGL aurora behind the hero. A single full-screen triangle runs an fbm-noise
 * fragment shader that flows navy → brand blue → purple, drifts with the cursor,
 * and shifts with scroll. Capped DPR, paused when off-screen, and disabled under
 * reduced motion or when WebGL is unavailable (the hero's CSS glows are the
 * fallback, so nothing ever ships blank).
 */

import { useEffect, useRef } from "react";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { scrollProgress, scrollVelocity } from "./scroll-engine";

const VERT = `
attribute vec2 uv;
attribute vec2 position;
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 0.0, 1.0);
}`;

const FRAG = `
precision highp float;
uniform float uTime;
uniform vec2 uRes;
uniform vec2 uMouse;
uniform float uScroll;
varying vec2 vUv;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float noise(vec2 p){
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i + vec2(0.0,0.0)), hash(i + vec2(1.0,0.0)), u.x),
             mix(hash(i + vec2(0.0,1.0)), hash(i + vec2(1.0,1.0)), u.x), u.y);
}
float fbm(vec2 p){
  // 4 octaves: on a soft, blurred aurora the 5th octave is imperceptible
  // and costs a full extra noise() per pixel per frame.
  float v = 0.0; float a = 0.5;
  for(int i = 0; i < 4; i++){ v += a * noise(p); p *= 2.0; a *= 0.5; }
  return v;
}
void main(){
  vec2 uv = vUv;
  float aspect = uRes.x / max(uRes.y, 1.0);
  vec2 p = vec2(uv.x * aspect, uv.y);
  float t = uTime * 0.04;
  vec2 q = p + vec2(uMouse.x * 0.30, uMouse.y * 0.18);
  float n  = fbm(q * 1.6 + vec2(t, t * 0.6 + uScroll * 0.6));
  float n2 = fbm(q * 2.7 - vec2(t * 0.7, t * 0.4 - uScroll * 0.3));

  vec3 navy   = vec3(0.027, 0.090, 0.190);
  vec3 blue   = vec3(0.294, 0.525, 0.894);
  vec3 purple = vec3(0.525, 0.380, 0.757);

  vec3 col = navy;
  col = mix(col, blue,   smoothstep(0.46, 0.98, n)  * 0.52);
  col = mix(col, purple, smoothstep(0.52, 1.02, n2) * 0.34);

  float vig = smoothstep(1.25, 0.15, length(uv - 0.5));
  col = mix(navy, col, vig);

  col += (hash(uv * uRes + t) * 2.0 - 1.0) * 0.022;
  gl_FragColor = vec4(col, 1.0);
}`;

export function ShaderBg({ className }: { className?: string }) {
  const reduce = useReducedMotion();
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (reduce) return;
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    let raf = 0;
    // Smoothed pointer, scoped to the hero.
    const mouse = { x: 0.5, y: 0.4, tx: 0.5, ty: 0.4 };
    let visible = true;
    type Disposer = () => void;
    const cleanups: Disposer[] = [];

    (async () => {
      let mod: typeof import("ogl");
      try {
        mod = await import("ogl");
      } catch {
        return; // no WebGL lib available; CSS fallback stands
      }
      if (disposed) return;

      const { Renderer, Triangle, Program, Mesh } = mod;
      let renderer: InstanceType<typeof Renderer>;
      try {
        // Aurora is soft and blurred, so it tolerates a low DPR; capping at
        // 1.3 roughly halves fragment count vs 1.75 with no visible loss.
        renderer = new Renderer({
          alpha: false,
          antialias: false,
          dpr: Math.min(1.3, window.devicePixelRatio || 1),
        });
      } catch {
        return;
      }
      const gl = renderer.gl;
      gl.canvas.style.width = "100%";
      gl.canvas.style.height = "100%";
      gl.canvas.style.display = "block";
      host.appendChild(gl.canvas);

      const program = new Program(gl, {
        vertex: VERT,
        fragment: FRAG,
        uniforms: {
          uTime: { value: 0 },
          uRes: { value: [1, 1] },
          uMouse: { value: [0.5, 0.4] },
          uScroll: { value: 0 },
        },
      });
      const mesh = new Mesh(gl, { geometry: new Triangle(gl), program });

      const resize = () => {
        const w = host.clientWidth || 1;
        const h = host.clientHeight || 1;
        renderer.setSize(w, h);
        program.uniforms.uRes.value = [gl.canvas.width, gl.canvas.height];
      };
      resize();
      const ro = new ResizeObserver(resize);
      ro.observe(host);
      cleanups.push(() => ro.disconnect());

      const onPointer = (e: PointerEvent) => {
        const r = host.getBoundingClientRect();
        mouse.tx = (e.clientX - r.left) / Math.max(r.width, 1);
        mouse.ty = 1 - (e.clientY - r.top) / Math.max(r.height, 1);
      };
      window.addEventListener("pointermove", onPointer, { passive: true });
      cleanups.push(() => window.removeEventListener("pointermove", onPointer));

      const io = new IntersectionObserver(
        ([entry]) => {
          visible = entry.isIntersecting;
        },
        { threshold: 0 },
      );
      io.observe(host);
      cleanups.push(() => io.disconnect());

      const start = performance.now();
      // Throttle to ~40fps: the aurora drifts slowly, so the extra frames are
      // imperceptible but cost real GPU time on every device.
      const frameInterval = 1000 / 40;
      let lastRender = 0;
      const root = document.documentElement;
      const loop = (now: number) => {
        raf = requestAnimationFrame(loop);
        if (!visible) return;
        // Freeze the aurora while scrolling: a moving gradient is imperceptible
        // mid-scroll, and a single full-screen shader render is one of the most
        // expensive things we can do on a frame. We bail on the data-scrolling
        // flag (set for the whole scroll, so no render slips through between
        // wheel ticks) as well as on raw velocity for momentum/programmatic
        // scrolls that don't set it.
        if (root.dataset.scrolling || Math.abs(scrollVelocity.get()) > 0.05) return;
        if (now - lastRender < frameInterval) return;
        lastRender = now;
        mouse.x += (mouse.tx - mouse.x) * 0.08;
        mouse.y += (mouse.ty - mouse.y) * 0.08;
        program.uniforms.uTime.value = (now - start) * 0.001;
        program.uniforms.uMouse.value = [mouse.x, mouse.y];
        program.uniforms.uScroll.value = scrollProgress.get();
        renderer.render({ scene: mesh });
      };
      raf = requestAnimationFrame(loop);
      cleanups.push(() => {
        cancelAnimationFrame(raf);
        const ext = gl.getExtension("WEBGL_lose_context");
        if (ext) ext.loseContext();
        if (gl.canvas.parentNode === host) host.removeChild(gl.canvas);
      });
    })();

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      cleanups.forEach((fn) => {
        fn();
      });
    };
  }, [reduce]);

  if (reduce) return null;
  return <div ref={hostRef} aria-hidden="true" className={className} />;
}
