"use client";

import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Bell,
  Building2,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  MapPin,
  ShieldAlert,
  Sparkles,
  Users,
} from "lucide-react";
import { motion } from "framer-motion";
import { BrandMark } from "@/components/app/brand-mark";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const features = [
  { title: "Attendance", description: "Track office, remote, late, and leave statuses in real time for seamless daily planning.", icon: ClipboardCheck, color: "text-[var(--color-primary)]", bg: "bg-[var(--color-primary-muted)] border border-[var(--color-primary-border)]" },
  { title: "Schedules", description: "Meetings and workspace events sit next to operational work in a single calendar view.", icon: CalendarDays, color: "text-[var(--color-success-text)]", bg: "bg-[var(--color-success-surface)] border border-[var(--color-success-border)]" },
  { title: "Notices", description: "Important updates reach managers and employees in the same shared workspace instantly.", icon: Bell, color: "text-[var(--color-warning-text)]", bg: "bg-[var(--color-warning-surface)] border border-[var(--color-warning-border)]" },
  { title: "Issues", description: "Feedback and blockers are logged, reviewed, and resolved with full context preserved.", icon: ShieldAlert, color: "text-[var(--color-danger-text)]", bg: "bg-[var(--color-danger-surface)] border border-[var(--color-danger-border)]" },
];

const managerHighlights = [
  "Track occupancy, attendance, task risk, and open issues from one dashboard.",
  "Publish notices and daily summaries without moving between separate tools.",
  "Set up office workspaces, invite teams, and keep location details current.",
];

const employeeHighlights = [
  "Check in for the day and see your current attendance status instantly.",
  "Review assigned work, deadlines, meetings, and office notices in one place.",
  "Submit workplace issues before they slow down the rest of the team.",
];

const howItWorksSteps = [
  { title: "Invite your team", description: "Securely add employees and assign access roles from a single management panel.", icon: Users, step: "01" },
  { title: "Set your office", description: "Define workspaces, map available desks, and set location details for your team.", icon: MapPin, step: "02" },
  { title: "Automate daily check-ins", description: "Start tracking attendance, tasks, and issues as they happen without scattered handoffs.", icon: Sparkles, step: "03" },
];

const containerVariants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.1 } },
};

const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: [0.25, 0.1, 0.25, 1] as const } },
};

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[var(--color-background)] text-[var(--color-foreground)]">
      {/* Header */}
      <header className="sticky top-0 z-50 border-b border-[var(--color-border)] bg-[var(--color-card)]/90 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <BrandMark />
          <nav className="flex items-center gap-2">
            <Button variant="ghost" size="sm" asChild>
              <Link href="/login">Log in</Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/register">Sign up free</Link>
            </Button>
          </nav>
        </div>
      </header>

      <main>
        {/* Hero Section */}
        <section className="relative overflow-hidden border-b border-[var(--color-border)]">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_50%_-20%,var(--color-primary)/8,transparent)]" />
          <div className="relative mx-auto max-w-5xl px-4 py-24 text-center sm:px-6 sm:py-32 lg:px-8">
            <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
              <div className="mb-6 inline-flex items-center gap-1.5 rounded-full border border-[var(--color-primary-border)] bg-[var(--color-primary-muted)] px-3.5 py-1.5 text-xs font-semibold text-[var(--color-primary-text)]">
                <BadgeCheck className="h-3.5 w-3.5" />
                Office operations ledger
              </div>
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.1 }}
              className="mx-auto max-w-4xl text-4xl font-bold leading-tight tracking-tight text-[var(--color-foreground)] sm:text-5xl lg:text-6xl"
            >
              One workspace for{" "}
              <span className="text-[var(--color-primary)]">managers and employees</span>{" "}
              to stay aligned.
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.2 }}
              className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-[var(--color-muted-foreground)]"
            >
              Office Ledger keeps attendance, schedules, task progress, notices, and issue tracking in a shared flow built for daily office work.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.3 }}
              className="mt-10 flex flex-wrap items-center justify-center gap-3"
            >
              <Button size="lg" asChild>
                <Link href="/register">
                  Get started free
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button variant="outline" size="lg" asChild>
                <Link href="/login">Log in to workspace</Link>
              </Button>
            </motion.div>

            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.8, delay: 0.5 }}
              className="mt-14 flex flex-wrap items-center justify-center gap-6 text-sm text-[var(--color-muted-foreground)]"
            >
              {["No credit card required", "Free to get started", "Role-based access"].map((item) => (
                <span key={item} className="flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[var(--color-success-text)]" />
                  {item}
                </span>
              ))}
            </motion.div>
          </div>
        </section>

        {/* Features Grid */}
        <section className="border-b border-[var(--color-border)] bg-[var(--color-card)] py-20 px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5 }}
              className="mb-14 text-center"
            >
              <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-[var(--color-primary)]">What stays connected</p>
              <h2 className="text-3xl font-bold tracking-tight text-[var(--color-foreground)] sm:text-4xl">Daily operations without scattered handoffs.</h2>
              <p className="mt-4 text-[var(--color-muted-foreground)]">Every piece of your office workflow lives in one place.</p>
            </motion.div>

            <motion.div
              variants={containerVariants}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, margin: "-50px" }}
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
            >
              {features.map((feature) => (
                <motion.div key={feature.title} variants={itemVariants}>
                  <Link href="/register" className="group block h-full rounded-xl border border-[var(--color-border)] bg-[var(--color-card)] p-6 transition-all duration-200 hover:border-[var(--color-primary-border)] hover:shadow-lg hover:-translate-y-0.5">
                    <div className={cn("mb-4 inline-flex h-10 w-10 items-center justify-center rounded-lg", feature.bg)}>
                      <feature.icon className={cn("h-5 w-5", feature.color)} />
                    </div>
                    <h3 className="font-semibold text-[var(--color-foreground)] transition-colors group-hover:text-[var(--color-primary)]">{feature.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-[var(--color-muted-foreground)]">{feature.description}</p>
                  </Link>
                </motion.div>
              ))}
            </motion.div>
          </div>
        </section>

        {/* For Managers Section */}
        <section className="border-b border-[var(--color-border)] py-20 px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <div className="grid gap-16 lg:grid-cols-2 lg:items-center">
              <motion.div
                initial={{ opacity: 0, x: -30 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.6 }}
                className="space-y-6"
              >
                <div className="inline-flex items-center gap-2 rounded-full border border-[var(--color-border)] px-3 py-1 text-xs font-semibold text-[var(--color-muted-foreground)]">
                  <Building2 className="h-3.5 w-3.5" />
                  For managers
                </div>
                <h2 className="text-3xl font-bold tracking-tight text-[var(--color-foreground)] sm:text-4xl">
                  Run the office from a clear command center.
                </h2>
                <ul className="space-y-3">
                  {managerHighlights.map((item) => (
                    <li key={item} className="flex items-start gap-3">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-success-text)]" />
                      <span className="text-[var(--color-muted-foreground)]">{item}</span>
                    </li>
                  ))}
                </ul>
                <Button asChild>
                  <Link href="/login">
                    Login as manager
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, x: 30 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.6, delay: 0.1 }}
                className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-card)] p-8 shadow-sm"
              >
                <div className="space-y-3">
                  {["Command center dashboard", "Team attendance overview", "Daily summary & reports", "Inbox and approvals"].map((item, i) => (
                    <div key={item} className={cn("flex items-center gap-3 rounded-lg border border-[var(--color-border)] p-3", i === 0 && "border-[var(--color-primary)]/30 bg-[var(--color-primary)]/5")}>
                      <div className={cn("h-2 w-2 rounded-full", i === 0 ? "bg-[var(--color-primary)]" : "bg-[var(--color-border)]")} />
                      <span className={cn("text-sm font-medium", i === 0 ? "text-[var(--color-primary)]" : "text-[var(--color-muted-foreground)]")}>{item}</span>
                    </div>
                  ))}
                </div>
              </motion.div>
            </div>
          </div>
        </section>

        {/* For Employees Section */}
        <section className="border-b border-[var(--color-border)] bg-[var(--color-card)] py-20 px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <div className="grid gap-16 lg:grid-cols-2 lg:items-center">
              <motion.div
                initial={{ opacity: 0, x: -30 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.6, delay: 0.1 }}
                className="order-2 rounded-2xl border border-[var(--color-border)] bg-[var(--color-background)] p-8 shadow-sm lg:order-1"
              >
                <div className="space-y-3">
                  {["Personal attendance & check-in", "My tasks and deadlines", "Leave request status", "Office announcements"].map((item, i) => (
                    <div key={item} className={cn("flex items-center gap-3 rounded-lg border border-[var(--color-border)] p-3", i === 0 && "border-[var(--color-success-border)] bg-[var(--color-success-muted)]")}>
                      <div className={cn("h-2 w-2 rounded-full", i === 0 ? "bg-[var(--color-success-text)]" : "bg-[var(--color-border)]")} />
                      <span className={cn("text-sm font-medium", i === 0 ? "text-[var(--color-success-text)]" : "text-[var(--color-muted-foreground)]")}>{item}</span>
                    </div>
                  ))}
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, x: 30 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.6 }}
                className="order-1 space-y-6 lg:order-2"
              >
                <div className="inline-flex items-center gap-2 rounded-full border border-[var(--color-border)] px-3 py-1 text-xs font-semibold text-[var(--color-muted-foreground)]">
                  <Users className="h-3.5 w-3.5" />
                  For employees
                </div>
                <h2 className="text-3xl font-bold tracking-tight text-[var(--color-foreground)] sm:text-4xl">
                  Start the day with the work that matters.
                </h2>
                <ul className="space-y-3">
                  {employeeHighlights.map((item) => (
                    <li key={item} className="flex items-start gap-3">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-success-text)]" />
                      <span className="text-[var(--color-muted-foreground)]">{item}</span>
                    </li>
                  ))}
                </ul>
                <Button variant="outline" asChild>
                  <Link href="/login">
                    Login as employee
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </motion.div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section className="border-b border-[var(--color-border)] py-20 px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5 }}
              className="mb-14 text-center"
            >
              <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-[var(--color-primary)]">Simple onboarding</p>
              <h2 className="text-3xl font-bold tracking-tight text-[var(--color-foreground)] sm:text-4xl">Up and running in minutes.</h2>
              <p className="mt-4 text-[var(--color-muted-foreground)]">Three steps to a fully operational office ledger.</p>
            </motion.div>

            <motion.div
              variants={containerVariants}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, margin: "-50px" }}
              className="grid gap-8 md:grid-cols-3"
            >
              {howItWorksSteps.map((step) => (
                <motion.div key={step.title} variants={itemVariants} className="relative flex flex-col items-center text-center">
                  <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-xl border border-[var(--color-primary-border)] bg-[var(--color-primary-muted)] text-[var(--color-primary)]">
                    <step.icon className="h-6 w-6" />
                  </div>
                  <div className="mb-1 text-xs font-semibold uppercase tracking-widest text-[var(--color-muted-foreground)]">Step {step.step}</div>
                  <h3 className="mb-2 text-lg font-semibold text-[var(--color-foreground)]">{step.title}</h3>
                  <p className="max-w-xs text-sm leading-relaxed text-[var(--color-muted-foreground)]">{step.description}</p>
                </motion.div>
              ))}
            </motion.div>
          </div>
        </section>

        {/* CTA Section */}
        <section className="py-24 px-4 text-center sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5 }}
              className="space-y-6"
            >
              <h2 className="text-3xl font-bold tracking-tight text-[var(--color-foreground)] sm:text-4xl">
                Ready to unify your office?
              </h2>
              <p className="text-lg text-[var(--color-muted-foreground)]">
                Join modern teams already using Office Ledger to stay aligned every day.
              </p>
              <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
                <Button size="lg" asChild>
                  <Link href="/register">
                    Get started free
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button variant="outline" size="lg" asChild>
                  <Link href="mailto:contact@ledgercross.com">Contact sales</Link>
                </Button>
              </div>
            </motion.div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-[var(--color-border)] bg-[var(--color-card)] px-4 py-8 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
            <div className="flex items-center gap-3">
              <img src="/ledgercross-logo.svg" alt="Ledgercross" className="h-6 w-6 opacity-60" />
              <p className="text-sm text-[var(--color-muted-foreground)]">A product of <span className="font-medium text-[var(--color-foreground)]">Ledgercross</span></p>
            </div>
            <div className="flex items-center gap-4">
              <Link href="/login" className="text-sm text-[var(--color-muted-foreground)] hover:text-[var(--color-foreground)] transition-colors">Log in</Link>
              <Link href="/register" className="text-sm text-[var(--color-muted-foreground)] hover:text-[var(--color-foreground)] transition-colors">Sign up</Link>
            </div>
          </div>
          <div className="mt-6 border-t border-[var(--color-border)] pt-6 text-center text-xs text-[var(--color-muted-foreground)]">
            © {new Date().getFullYear()} Ledgercross. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
}
