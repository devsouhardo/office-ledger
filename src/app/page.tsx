"use client";

import { motion, useScroll, useTransform } from "framer-motion";
import { ArrowRight, Building2, ListChecks, MapPin, ShieldCheck, Workflow } from "lucide-react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BrandMark } from "@/components/app/brand-mark";
import { Atmosphere } from "@/components/landing/atmosphere";
import { CommandCenter } from "@/components/landing/command-center";
import { Marquee } from "@/components/landing/marquee";
import type { Step } from "@/components/landing/pinned-steps";
import { DemoTag, EASE_EXPO, Reveal, TiltCard } from "@/components/landing/primitives";
import {
  AnalyticsBoard,
  EmployeeWorkdayCard,
  ManagerInboxCard,
} from "@/components/landing/showcase";
import { Button } from "@/components/ui/button";
import { useReducedMotion } from "@/lib/use-reduced-motion";
import { cn } from "@/lib/utils";

// Below-the-fold heavy sections: code-split so the initial bundle that
// hydrates the hero stays small. SSR stays on (default), so content is still
// server-rendered for SEO and no-JS; only the client chunk is deferred.
const FeatureWall = dynamic(() =>
  import("@/components/landing/feature-wall").then((m) => m.FeatureWall),
);
const PinnedSteps = dynamic(() =>
  import("@/components/landing/pinned-steps").then((m) => m.PinnedSteps),
);
// Pure eye candy, no SSR value (WebGL canvas / smooth-scroll rig): keep them
// out of the critical bundle entirely and mount client-side after first paint.
const ShaderBg = dynamic(() => import("@/components/landing/shader-bg").then((m) => m.ShaderBg), {
  ssr: false,
});
const ScrollEngine = dynamic(
  () => import("@/components/landing/scroll-engine").then((m) => m.ScrollEngine),
  { ssr: false },
);

const managerPoints = [
  "Attendance exceptions, leave, remote, and complaints land in one queue, grouped by the decision they need.",
  "Approve, route, or push back with the full context attached. No chasing across chats and inboxes.",
  "Invite the team, set office rules, and keep memberships and locations current from one panel.",
];

const employeePoints = [
  "Check in, request leave, and see today's status without asking anyone.",
  "Tasks, deadlines, meetings, and notices sit in one place before the day starts.",
  "Raise a workplace issue with enough context for a manager to act on it quickly.",
];

const steps: Step[] = [
  {
    n: "01",
    title: "Invite the team",
    body: "Add employees, approve memberships, and assign roles from one panel.",
    icon: Building2,
  },
  {
    n: "02",
    title: "Set the office",
    body: "Define the organization, office locations, workspaces, and daily operating rules.",
    icon: MapPin,
  },
  {
    n: "03",
    title: "Run the workday",
    body: "Track attendance, approvals, tasks, meetings, and issues as they happen.",
    icon: Workflow,
  },
];

const capabilityLine = ["Attendance", "Approvals", "Tasks", "Notices", "Performance"];
const marqueeItems = [
  "Attendance",
  "Approvals",
  "Tasks",
  "Notices",
  "Meetings",
  "Complaints",
  "Performance",
];

export default function LandingPage() {
  const reduce = useReducedMotion();
  const heroRef = useRef<HTMLElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const [booted, setBooted] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setBooted(true), 240);
    return () => clearTimeout(t);
  }, []);

  // Scroll-linked parallax for the hero: the title recedes and fades while the
  // dashboard drifts up and settles, giving the first scroll real depth.
  const { scrollYProgress } = useScroll({ target: heroRef, offset: ["start start", "end start"] });
  const titleY = useTransform(scrollYProgress, [0, 1], [0, -40]);
  const titleOpacity = useTransform(scrollYProgress, [0, 0.55], [1, 0]);
  // NOTE: the dashboard is intentionally NOT scroll-parallaxed — a calmer first
  // scroll, and one less scroll-linked transform driving the glass panel. The
  // backdrop-filter scroll cost itself is handled globally: <html data-scrolling>
  // suspends the blur on glass surfaces (and pauses the shader) for the duration
  // of any scroll, so the panel never re-rasterizes its blurred backdrop mid-scroll.

  useEffect(() => {
    let ticking = false;
    const update = () => {
      ticking = false;
      const bottom = heroRef.current?.getBoundingClientRect().bottom ?? 0;
      setScrolled(bottom <= 72);
    };
    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <div className="relative min-h-screen bg-[var(--color-background)] text-[var(--color-foreground)]">
      <ScrollEngine />
      {/* Page-wide cloud atmosphere behind the light sections (navy sections
          are opaque and sit above it). Fixed, so clouds drift in place. */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10">
        <Atmosphere tone="light" motes={22} />
      </div>
      {/* ── Header ─────────────────────────────────────────── */}
      <header
        className={cn(
          "scroll-deblur fixed inset-x-0 top-0 z-40 text-white transition-all duration-300",
          scrolled
            ? "border-b border-white/10 bg-[var(--color-office-navy)]/90 shadow-[0_12px_40px_rgb(10_31_61_/_0.28)] backdrop-blur-md"
            : "border-b border-transparent bg-transparent",
        )}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <BrandMark className="text-white" />
          <nav className="flex items-center gap-1.5 sm:gap-2">
            <Button
              variant="ghost"
              size="sm"
              className="text-white/85 hover:bg-white/10 hover:text-white"
              asChild
            >
              <Link href="/login">Log in</Link>
            </Button>
            <Button
              size="sm"
              className="bg-[var(--color-primary-solid)] text-white shadow-md shadow-[var(--color-primary)]/30 transition-all hover:-translate-y-px hover:bg-[var(--color-primary-solid-hover)] hover:shadow-lg hover:shadow-[var(--color-primary)]/40"
              asChild
            >
              <Link href="/register">Sign up free</Link>
            </Button>
          </nav>
        </div>
      </header>

      <main>
        {/* ── Hero (vertical: title over dashboard) ─────────── */}
        <section
          ref={heroRef}
          className="relative flex min-h-[100svh] flex-col overflow-hidden bg-[var(--color-office-navy)] text-white"
        >
          {/* WebGL aurora (falls back to the CSS glows below under reduced
              motion or no-WebGL). Then a drifting grid for structure. */}
          <ShaderBg className="pointer-events-none absolute inset-0" />
          {/* Drifting structural grid. The mask sits on this static, clipped
              wrapper; the grid itself is an oversized child translated on the
              compositor (transform, not background-position, so it never
              repaints mid-scroll). One-tile (38px) travel keeps the loop
              seamless under the fixed mask. */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden [mask-image:radial-gradient(ellipse_100%_60%_at_50%_0%,black,transparent_82%)]">
            <div className="animate-grid-drift absolute -inset-10 bg-[linear-gradient(rgba(255,255,255,0.045)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.045)_1px,transparent_1px)] bg-[size:38px_38px]" />
          </div>
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_90%_46%_at_50%_-6%,rgb(75_134_228_/_0.32),transparent_60%)]" />
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_46%_40%_at_16%_44%,rgb(134_97_193_/_0.20),transparent_64%)]" />
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_46%_40%_at_84%_40%,rgb(75_134_228_/_0.16),transparent_64%)]" />
          <Atmosphere tone="dark" motes={16} />

          <div className="relative mx-auto flex w-full max-w-6xl flex-col items-center px-4 pb-20 pt-28 text-center sm:px-6 sm:pt-32 lg:pt-36">
            {/* Title block — parallaxes out on scroll */}
            <motion.div
              style={reduce ? undefined : { y: titleY, opacity: titleOpacity }}
              className="flex flex-col items-center"
            >
              <div
                className="hero-item inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.08] px-3 py-1 text-xs font-medium text-white/85 backdrop-blur-sm"
                style={{ "--d": "0.04s" } as React.CSSProperties}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                Daily operations, one record
              </div>

              <h1
                className="mt-6 max-w-4xl text-balance text-[2.85rem] font-bold leading-[1.0] tracking-[-0.035em] text-white sm:text-6xl lg:text-7xl"
                aria-label="Clarity, codified."
              >
                <span
                  className="hero-word"
                  style={{ "--d": "0.12s" } as React.CSSProperties}
                  aria-hidden="true"
                >
                  Clarity,
                </span>{" "}
                <span
                  className="hero-word"
                  style={{ "--d": "0.21s" } as React.CSSProperties}
                  aria-hidden="true"
                >
                  codified.
                </span>
              </h1>

              <p
                className="hero-item mt-6 max-w-2xl text-pretty text-lg leading-relaxed text-white/75"
                style={{ "--d": "0.30s" } as React.CSSProperties}
              >
                Attendance, approvals, tasks, and notices in one record. Managers see what needs a
                decision today. Employees see exactly where they stand.
              </p>

              <div
                className="hero-item mt-9 flex flex-wrap items-center justify-center gap-3"
                style={{ "--d": "0.38s" } as React.CSSProperties}
              >
                <Button
                  size="lg"
                  className="bg-[var(--color-primary-solid)] text-white shadow-lg shadow-[var(--color-primary)]/30 transition-all hover:-translate-y-0.5 hover:bg-[var(--color-primary-solid-hover)] hover:shadow-xl hover:shadow-[var(--color-primary)]/45"
                  asChild
                >
                  <Link href="/register">
                    Start your office ledger
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  className="border-white/20 bg-white/[0.06] text-white shadow-none backdrop-blur-sm hover:bg-white/12 hover:text-white"
                  asChild
                >
                  <Link href="/login">Manager login</Link>
                </Button>
              </div>

              <ul
                className="hero-item mt-8 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-sm text-white/55"
                style={{ "--d": "0.46s" } as React.CSSProperties}
              >
                {capabilityLine.map((c, i) => (
                  <li key={c} className="flex items-center gap-3">
                    {i > 0 && (
                      <span className="h-1 w-1 rounded-full bg-white/25" aria-hidden="true" />
                    )}
                    {c}
                  </li>
                ))}
              </ul>
            </motion.div>

            {/* Command-center window — CSS rise-in, tilts to pointer. No scroll
                parallax: see note above (avoids backdrop-filter re-blur jank). */}
            <div className="relative mt-14 w-full max-w-5xl sm:mt-16">
              <div className="hero-dash relative">
                <div className="pointer-events-none absolute -inset-x-10 -top-14 bottom-0 bg-[radial-gradient(ellipse_70%_60%_at_50%_22%,rgb(75_134_228_/_0.40),transparent_70%)] blur-3xl" />
                <TiltCard className="relative" max={4}>
                  <CommandCenter booted={booted} />
                </TiltCard>
              </div>
            </div>
          </div>
        </section>

        {/* ── Velocity marquee ──────────────────────────────── */}
        <Marquee items={marqueeItems} />

        {/* ── Two audiences ─────────────────────────────────── */}
        <section className="border-b border-[var(--color-border)] px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
          <div className="mx-auto max-w-7xl">
            <Reveal className="mb-16 max-w-2xl">
              <h2 className="text-3xl font-bold tracking-tight text-[var(--color-foreground)] sm:text-4xl">
                One record, read two ways.
              </h2>
              <p className="mt-4 text-lg text-[var(--color-muted-foreground)]">
                Managers get a queue of decisions. Employees get a clear picture of their day. Both
                draw from the same source of truth.
              </p>
            </Reveal>

            {/* Managers */}
            <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
              <Reveal>
                <div className="inline-flex items-center gap-2 rounded-full border border-[var(--color-border)] bg-[var(--color-card)] px-3 py-1 text-xs font-semibold text-[var(--color-primary-text)]">
                  <ListChecks className="h-3.5 w-3.5" />
                  For managers
                </div>
                <h3 className="mt-4 text-2xl font-bold tracking-tight text-[var(--color-foreground)]">
                  Clear the decision queue without ambiguity.
                </h3>
                <ul className="mt-6 space-y-3.5">
                  {managerPoints.map((point) => (
                    <li
                      key={point}
                      className="flex items-start gap-3 text-[var(--color-muted-foreground)]"
                    >
                      <CheckIcon />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
                <Button
                  className="mt-7 bg-[var(--color-primary-solid)] text-white transition-transform hover:-translate-y-0.5 hover:bg-[var(--color-primary-solid-hover)]"
                  asChild
                >
                  <Link href="/login">
                    Open the manager workspace
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </Reveal>
              <Reveal delay={0.1}>
                <ManagerInboxCard />
              </Reveal>
            </div>

            {/* Employees */}
            <div className="mt-20 grid items-center gap-10 lg:grid-cols-2 lg:gap-16 lg:mt-28">
              <Reveal delay={0.1} className="order-2 lg:order-1">
                <EmployeeWorkdayCard />
              </Reveal>
              <Reveal className="order-1 lg:order-2">
                <div className="inline-flex items-center gap-2 rounded-full border border-[var(--color-border)] bg-[var(--color-card)] px-3 py-1 text-xs font-semibold text-[var(--color-success-text)]">
                  <MapPin className="h-3.5 w-3.5" />
                  For employees
                </div>
                <h3 className="mt-4 text-2xl font-bold tracking-tight text-[var(--color-foreground)]">
                  Start and finish the day in one place.
                </h3>
                <ul className="mt-6 space-y-3.5">
                  {employeePoints.map((point) => (
                    <li
                      key={point}
                      className="flex items-start gap-3 text-[var(--color-muted-foreground)]"
                    >
                      <CheckIcon />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
                <Button variant="outline" className="mt-7" asChild>
                  <Link href="/login">
                    See the employee workspace
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </Reveal>
            </div>
          </div>
        </section>

        {/* ── Features wall (every card a live demo) ────────── */}
        <FeatureWall />

        {/* ── Proof / analytics ─────────────────────────────── */}
        <section className="border-b border-white/40 px-4 py-20 sm:px-6 lg:px-8 lg:py-28">
          <div className="mx-auto max-w-6xl">
            <Reveal className="mb-12 max-w-2xl">
              <h2 className="text-3xl font-bold tracking-tight text-[var(--color-foreground)] sm:text-4xl">
                The record proves itself.
              </h2>
              <p className="mt-4 text-lg text-[var(--color-muted-foreground)]">
                Every check-in, approval, and hour rolls up into attendance and performance that
                stand up to scrutiny later.
              </p>
            </Reveal>
            <Reveal delay={0.1}>
              <AnalyticsBoard />
            </Reveal>
          </div>
        </section>

        {/* ── How it works (pinned, scroll-scrubbed) ────────── */}
        <PinnedSteps
          steps={steps}
          heading="How it works"
          intro="Three steps from an empty workspace to a daily record the whole team relies on."
        />

        {/* ── CTA close ─────────────────────────────────────── */}
        <section className="relative overflow-hidden bg-[var(--color-office-navy)] px-4 py-24 text-white sm:px-6 lg:px-8">
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.05)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.05)_1px,transparent_1px)] bg-[size:38px_38px] opacity-70 [mask-image:radial-gradient(ellipse_70%_80%_at_50%_50%,black,transparent_75%)]" />
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_55%_55%_at_50%_40%,rgb(75_134_228_/_0.22),transparent_70%)]" />
          <Atmosphere tone="dark" motes={12} />
          <div className="relative mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-2">
            <Reveal>
              <h2 className="text-balance text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-5xl">
                Replace scattered updates with one accountable record.
              </h2>
              <p className="mt-5 max-w-xl text-lg text-white/70">
                Start with attendance and approvals. Bring notices, tasks, issues, and performance
                into the same workspace as you go.
              </p>
              <div className="mt-9 flex flex-col gap-3 sm:flex-row">
                <Button
                  size="lg"
                  className="bg-[var(--color-primary-solid)] text-white shadow-lg shadow-[var(--color-primary)]/30 transition-all hover:-translate-y-0.5 hover:bg-[var(--color-primary-solid-hover)] hover:shadow-xl hover:shadow-[var(--color-primary)]/45"
                  asChild
                >
                  <Link href="/register">
                    Create your workspace
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button
                  variant="outline"
                  size="lg"
                  className="border-white/20 bg-white/[0.06] text-white shadow-none backdrop-blur-sm hover:bg-white/12 hover:text-white"
                  asChild
                >
                  <Link href="mailto:contact@ledgercross.com">Contact sales</Link>
                </Button>
              </div>
            </Reveal>
            <Reveal delay={0.1}>
              <CreateWorkspaceDemo />
            </Reveal>
          </div>
        </section>
      </main>

      {/* ── Footer ──────────────────────────────────────────── */}
      <footer className="relative overflow-hidden bg-[var(--color-office-navy)] px-4 py-10 text-white sm:px-6 lg:px-8">
        <div className="relative mx-auto max-w-7xl">
          <div className="flex flex-col items-center justify-between gap-6 sm:flex-row">
            <Link
              href="https://ledgercross.com"
              className="flex items-center gap-5 transition-opacity hover:opacity-85"
            >
              <span className="flex items-center gap-2.5">
                <Image
                  src="/office-ledger-icon-v2.png"
                  alt=""
                  width={40}
                  height={40}
                  className="h-10 w-10 rounded-lg object-contain"
                />
                <span className="text-sm font-semibold text-white">Office Ledger</span>
              </span>
              <span className="text-xs text-white/35">by</span>
              <Image
                src="/ledgercross-logo.svg"
                alt="Ledgercross"
                width={40}
                height={40}
                className="h-10 w-10 object-contain opacity-90"
              />
            </Link>
            <div className="flex items-center gap-5">
              <Link
                href="/login"
                className="text-sm text-white/60 transition-colors hover:text-white"
              >
                Log in
              </Link>
              <Link
                href="/register"
                className="text-sm text-white/60 transition-colors hover:text-white"
              >
                Sign up
              </Link>
            </div>
          </div>
          <div className="mt-8 border-t border-white/10 pt-6 text-center text-xs text-white/40">
            © {new Date().getFullYear()} Ledgercross. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
}

const WS_NAME = "Acme Operations";

function CreateWorkspaceDemo() {
  const reduce = useReducedMotion();
  const [phase, setPhase] = useState<"typing" | "creating" | "done">(reduce ? "done" : "typing");
  const [n, setN] = useState(reduce ? WS_NAME.length : 0);

  useEffect(() => {
    if (reduce) return;
    let typer: ReturnType<typeof setInterval>;
    const timers: ReturnType<typeof setTimeout>[] = [];
    let i = 0;

    const run = () => {
      // The loop restarts every ~4.2s; the prior cycle's timeouts have all
      // fired by now, so drop their stale ids instead of letting the array
      // grow unbounded for the life of the mount.
      timers.length = 0;
      setPhase("typing");
      setN(0);
      i = 0;
      typer = setInterval(() => {
        i += 1;
        setN(i);
        if (i >= WS_NAME.length) {
          clearInterval(typer);
          timers.push(setTimeout(() => setPhase("creating"), 600));
          timers.push(setTimeout(() => setPhase("done"), 1500));
          timers.push(setTimeout(run, 4200));
        }
      }, 80);
    };
    run();
    return () => {
      clearInterval(typer);
      timers.forEach(clearTimeout);
    };
  }, [reduce]);

  const done = phase === "done";
  return (
    <div className="glass-dark rounded-2xl p-5 sm:p-6">
      <div className="mb-4 flex items-center gap-2">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10">
          <Building2 className="h-4 w-4 text-[var(--color-office-lavender)]" />
        </span>
        <span className="text-sm font-semibold text-white">New workspace</span>
        <DemoTag tone="dark" className="ml-auto" />
      </div>

      <div className="mb-1.5 block text-xs font-medium text-white/55">Workspace name</div>
      <div className="flex items-center rounded-lg border border-white/15 bg-white/5 px-3 py-2.5 text-sm text-white">
        {WS_NAME.slice(0, n)}
        {!reduce && phase === "typing" && n < WS_NAME.length && (
          <span className="animate-caret ml-0.5 inline-block h-4 w-0.5 bg-[var(--color-office-blue)]" />
        )}
      </div>

      <motion.button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        animate={{ scale: phase === "creating" ? 0.97 : 1 }}
        className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-300"
        style={{ backgroundColor: done ? "var(--color-success)" : "var(--color-primary-solid)" }}
      >
        {phase === "creating" && (
          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/40 border-t-white" />
        )}
        {done && (
          <svg
            viewBox="0 0 24 24"
            className="h-4 w-4"
            aria-hidden="true"
            fill="none"
            stroke="currentColor"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path className="animate-draw-check" d="M20 6 9 17l-5-5" />
          </svg>
        )}
        {done ? "Workspace ready" : phase === "creating" ? "Creating…" : "Create workspace"}
      </motion.button>

      <AnimatePresenceLite show={done}>
        <div className="mt-4 grid grid-cols-3 gap-2">
          {[
            { k: "Team", v: "5 invited" },
            { k: "Office", v: "1 set up" },
            { k: "Status", v: "Live" },
          ].map((s) => (
            <div key={s.k} className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-2">
              <p className="text-[10px] uppercase tracking-wide text-white/45">{s.k}</p>
              <p className="mt-0.5 text-xs font-semibold text-white">{s.v}</p>
            </div>
          ))}
        </div>
      </AnimatePresenceLite>
    </div>
  );
}

/* Tiny height/opacity reveal so the success row doesn't shift layout abruptly. */
function AnimatePresenceLite({ show, children }: { show: boolean; children: React.ReactNode }) {
  return (
    <motion.div
      initial={false}
      animate={{ opacity: show ? 1 : 0, height: show ? "auto" : 0 }}
      transition={{ duration: 0.4, ease: EASE_EXPO }}
      style={{ overflow: "hidden" }}
    >
      {children}
    </motion.div>
  );
}

function CheckIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="mt-0.5 h-5 w-5 shrink-0 text-[var(--color-success-text)]"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}
