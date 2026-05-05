import Image from "next/image";
import Link from "next/link";
import { ArrowRight, BadgeCheck, BellRing, CalendarClock, ClipboardCheck, ShieldAlert } from "lucide-react";
import { BrandMark } from "@/components/app/brand-mark";

const managerHighlights = [
  "Track occupancy, attendance, task risk, and open issues from one dashboard.",
  "Publish notices and daily summaries without moving between separate tools.",
  "Set up office workspaces, invite teams, and keep location details current.",
];

const employeeHighlights = [
  "Check in for the day and see your current attendance status.",
  "Review assigned work, deadlines, meetings, and office notices.",
  "Submit workplace issues before they slow down the rest of the team.",
];

const featureCards = [
  {
    title: "Attendance",
    description: "Office, remote, late, and leave statuses stay visible for daily planning.",
    icon: ClipboardCheck,
  },
  {
    title: "Schedules",
    description: "Meetings and workspace events sit next to operational work.",
    icon: CalendarClock,
  },
  {
    title: "Notices",
    description: "Important updates reach managers and employees in the same workspace.",
    icon: BellRing,
  },
  {
    title: "Issues",
    description: "Feedback and blockers can be logged, reviewed, and resolved with context.",
    icon: ShieldAlert,
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-950">
      <header className="border-b border-slate-200 bg-white/90">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <BrandMark />
          <nav className="flex items-center gap-2">
            <Link
              href="/login"
              className="rounded-lg px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 hover:text-slate-950"
            >
              Log in
            </Link>
            <Link
              href="/register"
              className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800"
            >
              Sign up
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="relative isolate min-h-[72vh] overflow-hidden">
          <Image
            src="https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=1800&q=80"
            alt="Bright office workspace with shared desks"
            fill
            priority
            sizes="100vw"
            className="object-cover"
          />
          <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(15,23,42,0.82)_0%,rgba(15,23,42,0.62)_45%,rgba(15,23,42,0.16)_100%)]" />
          <div className="relative mx-auto flex min-h-[72vh] max-w-7xl items-center px-4 py-16 sm:px-6 lg:px-8">
            <div className="max-w-3xl space-y-8 text-white">
              <div className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/15 px-3 py-2 text-xs font-semibold uppercase text-cyan-100 backdrop-blur">
                <BadgeCheck className="h-4 w-4" />
                Office operations ledger
              </div>
              <div className="space-y-5">
                <h1 className="font-display text-4xl font-bold leading-tight sm:text-5xl lg:text-6xl">
                  One workspace for managers and employees to stay aligned.
                </h1>
                <p className="max-w-2xl text-base leading-7 text-slate-100 sm:text-lg">
                  Office Ledger keeps attendance, schedules, task progress, notices, and issue tracking in a shared flow built for daily office work.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href="/login"
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-teal-400 px-5 py-3 text-sm font-bold text-slate-950 transition hover:bg-cyan-300"
                >
                  Log in
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/register"
                  className="inline-flex items-center justify-center rounded-lg border border-white/45 bg-white/10 px-5 py-3 text-sm font-bold text-white backdrop-blur transition hover:bg-white/20"
                >
                  Sign up
                </Link>
              </div>
            </div>
          </div>
        </section>

        <section className="bg-white px-4 py-12 sm:px-6 lg:px-8">
          <div className="mx-auto grid max-w-7xl gap-6 md:grid-cols-2">
            <article className="rounded-lg border border-slate-200 bg-slate-50 p-6">
              <p className="text-xs font-bold uppercase text-teal-700">For managers</p>
              <h2 className="mt-3 font-display text-2xl font-bold text-slate-950">Run the office from a clear command center.</h2>
              <ul className="mt-5 space-y-3 text-sm leading-6 text-slate-600">
                {managerHighlights.map((item) => (
                  <li key={item} className="flex gap-3">
                    <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-teal-600" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <Link href="/login?role=manager" className="mt-6 inline-flex items-center gap-2 rounded-lg bg-slate-950 px-4 py-2 text-sm font-bold text-white">
                Login as manager
                <ArrowRight className="h-4 w-4" />
              </Link>
            </article>

            <article className="rounded-lg border border-slate-200 bg-cyan-50 p-6">
              <p className="text-xs font-bold uppercase text-cyan-800">For employees</p>
              <h2 className="mt-3 font-display text-2xl font-bold text-slate-950">Start the day with the work that matters.</h2>
              <ul className="mt-5 space-y-3 text-sm leading-6 text-slate-600">
                {employeeHighlights.map((item) => (
                  <li key={item} className="flex gap-3">
                    <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-cyan-700" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
              <Link href="/login?role=employee" className="mt-6 inline-flex items-center gap-2 rounded-lg bg-cyan-700 px-4 py-2 text-sm font-bold text-white">
                Login as employee
                <ArrowRight className="h-4 w-4" />
              </Link>
            </article>
          </div>
        </section>

        <section className="px-4 py-12 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <div className="max-w-2xl space-y-3">
              <p className="text-xs font-bold uppercase text-teal-700">What stays connected</p>
              <h2 className="font-display text-3xl font-bold text-slate-950">Daily operations without scattered handoffs.</h2>
            </div>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {featureCards.map((feature) => {
                const Icon = feature.icon;

                return (
                  <article key={feature.title} className="rounded-lg border border-slate-200 bg-white p-5 shadow-sm">
                    <span className="grid h-11 w-11 place-items-center rounded-lg bg-teal-100 text-teal-800">
                      <Icon className="h-5 w-5" />
                    </span>
                    <h3 className="mt-5 font-display text-xl font-bold text-slate-950">{feature.title}</h3>
                    <p className="mt-2 text-sm leading-6 text-slate-600">{feature.description}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
