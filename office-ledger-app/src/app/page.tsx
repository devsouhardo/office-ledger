"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BadgeCheck,
  Bell,
  Building2,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  LayoutDashboard,
  ListChecks,
  MapPin,
  ShieldAlert,
  Sparkles,
  UserCheck,
  Users,
  Workflow,
} from "lucide-react";
import { motion } from "framer-motion";
import { BrandMark } from "@/components/app/brand-mark";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const features = [
  { title: "Attendance control", description: "Office, remote, late, leave, and missing checkout records stay visible to managers and employees.", icon: ClipboardCheck, color: "text-[var(--color-primary-text)]", bg: "bg-[var(--color-primary-muted)] border border-[var(--color-primary-border)]" },
  { title: "Approval queues", description: "Remote work, late arrivals, leave, holiday requests, and complaints move through review with context.", icon: ListChecks, color: "text-[var(--color-success-text)]", bg: "bg-[var(--color-success-surface)] border border-[var(--color-success-border)]" },
  { title: "Daily communications", description: "Notices, meetings, and announcements sit beside the actual workday record.", icon: Bell, color: "text-[var(--color-warning-text)]", bg: "bg-[var(--color-warning-surface)] border border-[var(--color-warning-border)]" },
  { title: "Work follow-up", description: "Tasks, issues, EOD updates, and performance signals stay connected to the people responsible.", icon: ShieldAlert, color: "text-[var(--color-danger-text)]", bg: "bg-[var(--color-danger-surface)] border border-[var(--color-danger-border)]" },
];

const managerHighlights = [
  "Review attendance exceptions, leave requests, and open issues before they become follow-up work.",
  "Publish notices, assign work, and keep the team aligned from a single management surface.",
  "Invite employees, manage memberships, and keep office location details current.",
];

const employeeHighlights = [
  "Check in, check out, request leave, and see the current status without asking a manager.",
  "Review tasks, deadlines, meetings, and office notices before starting the day.",
  "Raise workplace issues with enough context for managers to act quickly.",
];

const howItWorksSteps = [
  { title: "Invite your team", description: "Add employees, approve memberships, and assign access roles from one panel.", icon: Users, step: "01" },
  { title: "Set your office", description: "Define the organization profile, office location, workspaces, and daily operating rules.", icon: MapPin, step: "02" },
  { title: "Run the workday", description: "Track attendance, approvals, tasks, meetings, notices, and issues as they happen.", icon: Sparkles, step: "03" },
];

const heroPillars = [
  { title: "Attendance ledger", description: "Check-ins, late records, leave, and remote days.", icon: UserCheck },
  { title: "Manager inbox", description: "Requests and exceptions routed for review.", icon: ListChecks },
  { title: "Office timeline", description: "Meetings, notices, holidays, and updates.", icon: CalendarDays },
  { title: "Accountable follow-up", description: "Tasks, issues, EOD, and audit history.", icon: Workflow },
];

const tickerItems = [
  { value: "Attendance", label: "check-ins, late records, leave, and remote days" },
  { value: "Approvals", label: "manager queues for requests and exceptions" },
  { value: "Tasks", label: "assigned work, deadlines, and EOD follow-up" },
  { value: "Notices", label: "announcements, meetings, and holidays" },
  { value: "Issues", label: "workplace complaints with audit history" },
  { value: "Reports", label: "daily records managers can actually review" },
];

const managerPanelRows = [
  { title: "Attendance exception", meta: "Late review", status: "Needs decision", tone: "text-[var(--color-warning-text)]" },
  { title: "Leave request", meta: "2 days", status: "Ready to approve", tone: "text-[var(--color-success-text)]" },
  { title: "Workplace issue", meta: "Facilities", status: "Owner assigned", tone: "text-[var(--color-primary-text)]" },
];

const employeePanelRows = [
  { title: "Today", meta: "Checked in at 9:12 AM", status: "Present", tone: "text-[var(--color-success-text)]" },
  { title: "Taskboard", meta: "3 active items", status: "In progress", tone: "text-[var(--color-primary-text)]" },
  { title: "Leave request", meta: "June 12", status: "Under review", tone: "text-[var(--color-warning-text)]" },
];

const workflowRows = [
  { title: "Remote request", status: "Review owner assigned", icon: FileCheck2 },
  { title: "Late arrival", status: "Exception captured", icon: ShieldAlert },
  { title: "Team notice", status: "Published to workspace", icon: Bell },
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
  const heroRef = useRef<HTMLElement>(null);
  const [isHeaderGlass, setIsHeaderGlass] = useState(false);

  useEffect(() => {
    const updateHeader = () => {
      const heroBottom = heroRef.current?.getBoundingClientRect().bottom ?? 0;
      setIsHeaderGlass(heroBottom <= 76);
    };

    updateHeader();
    window.addEventListener("scroll", updateHeader, { passive: true });
    window.addEventListener("resize", updateHeader);

    return () => {
      window.removeEventListener("scroll", updateHeader);
      window.removeEventListener("resize", updateHeader);
    };
  }, []);

  return (
    <div className="min-h-screen bg-[var(--color-background)] text-[var(--color-foreground)]">
      {/* Header */}
      <header
        className={cn(
          "fixed inset-x-0 top-0 z-50 text-white transition-all duration-300",
          isHeaderGlass
            ? "border-b border-white/10 bg-[var(--color-office-navy)]/86 shadow-[0_18px_60px_rgb(10_31_61_/_0.20)] backdrop-blur-[12px]"
            : "border-b border-transparent bg-transparent shadow-none backdrop-blur-0",
        )}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <BrandMark className="text-white" />
          <nav className="flex items-center gap-2">
            <Button variant="ghost" size="sm" className="text-white/88 hover:bg-white/10 hover:text-white" asChild>
              <Link href="/login">Log in</Link>
            </Button>
            <Button size="sm" className="bg-[var(--color-primary-solid)] text-white shadow-lg shadow-[var(--color-primary)]/24 hover:bg-[var(--color-primary-solid-hover)]" asChild>
              <Link href="/register">Sign up free</Link>
            </Button>
          </nav>
        </div>
      </header>

      <main>
        {/* Hero Section */}
        <section ref={heroRef} className="relative overflow-hidden bg-[var(--color-office-navy)] text-white">
          <div className="absolute inset-0">
            <Image
              src="/landing-sky-bg.jpg"
              alt=""
              fill
              priority
              sizes="100vw"
              className="object-cover object-top opacity-80"
            />
          </div>
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(10_31_61_/_0.86)_0%,rgb(10_31_61_/_0.74)_46%,rgb(10_31_61_/_0.94)_100%)]" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_72%_42%_at_50%_18%,rgb(75_134_228_/_0.24),transparent_68%)]" />
          <div className="absolute inset-x-0 bottom-0 h-36 bg-[linear-gradient(180deg,transparent_0%,rgb(134_97_193_/_0.18)_44%,var(--color-background)_100%)]" />
          <div className="relative mx-auto max-w-7xl px-4 pb-24 pt-20 text-center sm:px-6 sm:pb-28 sm:pt-24 lg:px-8">
            <motion.div className="flex justify-center" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
              <div className="mb-6 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white/90 shadow-sm shadow-black/10 backdrop-blur-sm">
                <BadgeCheck className="h-3.5 w-3.5" />
                Daily operations for office teams
              </div>
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.1 }}
              className="mx-auto max-w-3xl text-4xl font-bold leading-tight tracking-tight text-white sm:text-5xl lg:text-6xl"
            >
              Office Ledger
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.2 }}
              className="mx-auto mt-5 max-w-3xl text-lg leading-relaxed text-white/76"
            >
              Keep attendance, approvals, notices, tasks, and workplace follow-up in one auditable record, so managers know what needs action and employees know where they stand.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.3 }}
              className="mt-9 flex flex-wrap items-center justify-center gap-3"
            >
              <Button size="lg" className="bg-[var(--color-primary-solid)] text-white hover:bg-[var(--color-primary-solid-hover)]" asChild>
                <Link href="/register">
                  Start your office ledger
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
              <Button variant="outline" size="lg" className="border-white/20 bg-white/10 text-white shadow-none hover:bg-white/16 hover:text-white" asChild>
                <Link href="/login">Manager login</Link>
              </Button>
            </motion.div>

            <motion.div
              variants={containerVariants}
              initial="hidden"
              animate="visible"
              className="mx-auto mt-12 grid max-w-5xl gap-px overflow-hidden rounded-xl border border-white/12 bg-white/12 text-left shadow-2xl shadow-black/18 sm:grid-cols-2 lg:grid-cols-4"
            >
              {heroPillars.map((item) => (
                <motion.div
                  key={item.title}
                  variants={itemVariants}
                  whileHover={{ y: -6, scale: 1.015 }}
                  transition={{ duration: 0.22, ease: "easeOut" }}
                  className="group relative overflow-hidden bg-[var(--color-office-navy)]/64 px-4 py-4 backdrop-blur-md transition-colors duration-200 hover:bg-[var(--color-office-navy)]/82"
                >
                  <div className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100">
                    <div className="absolute -right-8 -top-8 h-24 w-24 rounded-full bg-[var(--color-primary)]/22 blur-2xl" />
                    <div className="absolute bottom-0 left-0 h-px w-full bg-[linear-gradient(90deg,transparent,var(--color-primary),transparent)]" />
                  </div>
                  <item.icon className="relative mb-3 h-4 w-4 text-[var(--color-office-lavender)] transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:scale-110 group-hover:text-white" />
                  <p className="text-sm font-semibold text-white">{item.title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-white/58 transition-colors duration-200 group-hover:text-white/76">{item.description}</p>
                </motion.div>
              ))}
            </motion.div>
          </div>
        </section>

        {/* Operations Ticker */}
        <section className="relative z-10 -mt-8 overflow-hidden border-y border-white/16 bg-[var(--color-office-lavender)]/95 py-2.5 text-[var(--color-foreground)] shadow-[0_-18px_50px_rgb(10_31_61_/_0.12)]">
          <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-24 bg-[linear-gradient(90deg,rgb(230_230_250_/_0.94)_0%,transparent_100%)]" />
          <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-24 bg-[linear-gradient(270deg,rgb(230_230_250_/_0.94)_0%,transparent_100%)]" />
          <motion.div
            className="flex w-max gap-7 px-4"
            animate={{ x: ["0%", "-50%"] }}
            transition={{ duration: 42, ease: "linear", repeat: Infinity }}
          >
            {[...tickerItems, ...tickerItems].map((item, index) => (
              <div
                key={`${item.value}-${index}`}
                className="flex min-w-max items-center gap-2.5"
              >
                <span className="text-[13px] font-semibold text-[var(--color-office-navy)]">{item.value}</span>
                <span className="h-1 w-1 rounded-full bg-[var(--color-primary)]/34" />
                <span className="text-[13px] text-[var(--color-secondary-text)]">{item.label}</span>
              </div>
            ))}
          </motion.div>
        </section>

        {/* Features Grid */}
        <section className="relative overflow-hidden border-b border-[var(--color-border)] bg-[linear-gradient(180deg,var(--color-office-lavender)_0%,var(--color-background)_42%,#FFFFFF_100%)] px-4 pb-18 pt-18 sm:px-6 lg:px-8">
          <div className="absolute inset-x-0 top-0 h-24 bg-[linear-gradient(180deg,rgb(10_31_61_/_0.08)_0%,rgb(230_230_250_/_0.38)_52%,transparent_100%)]" />
          <div className="relative mx-auto max-w-7xl">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5 }}
              className="mb-12 max-w-3xl"
            >
              <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-[var(--color-primary-text)]">Operational coverage</p>
              <h2 className="text-3xl font-bold tracking-tight text-[var(--color-foreground)] sm:text-4xl">One system for the office workday.</h2>
              <p className="mt-4 text-[var(--color-muted-foreground)]">Office Ledger connects the routine records that usually live in separate chats, sheets, and inboxes.</p>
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
                  <Link href="/register" className="group block h-full rounded-xl border border-[var(--color-border)] bg-[var(--color-card)] p-6 shadow-[0_8px_24px_rgb(10_31_61_/_0.06)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--color-primary-border)] hover:shadow-lg">
                    <div className={cn("mb-4 inline-flex h-10 w-10 items-center justify-center rounded-lg", feature.bg)}>
                      <feature.icon className={cn("h-5 w-5", feature.color)} />
                    </div>
                    <h3 className="font-semibold text-[var(--color-foreground)] transition-colors group-hover:text-[var(--color-primary-text)]">{feature.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-[var(--color-muted-foreground)]">{feature.description}</p>
                  </Link>
                </motion.div>
              ))}
            </motion.div>
          </div>
        </section>

        {/* For Managers Section */}
        <section className="border-b border-[var(--color-border)] bg-[var(--color-card)] px-4 py-20 sm:px-6 lg:px-8">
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
                  Give managers the control room without the clutter.
                </h2>
                <p className="max-w-xl text-[var(--color-muted-foreground)]">
                  Daily exceptions, requests, and follow-up work are grouped by decision, not scattered by channel.
                </p>
                <ul className="space-y-3">
                  {managerHighlights.map((item) => (
                    <li key={item} className="flex items-start gap-3">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--color-success-text)]" />
                      <span className="text-[var(--color-muted-foreground)]">{item}</span>
                    </li>
                  ))}
                </ul>
                <Button className="bg-[var(--color-primary-solid)] text-white hover:bg-[var(--color-primary-solid-hover)]" asChild>
                  <Link href="/login">
                    View manager workspace
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, x: 30 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.6, delay: 0.1 }}
                className="relative overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-card)] p-6 shadow-[0_8px_24px_rgb(10_31_61_/_0.06)]"
              >
                <div className="absolute inset-0 opacity-16">
                  <Image
                    src="/landing-office-bg.jpg"
                    alt=""
                    fill
                    sizes="(min-width: 1024px) 40vw, 100vw"
                    className="object-cover object-center"
                  />
                </div>
                <div className="absolute inset-0 bg-[linear-gradient(135deg,rgb(255_255_255_/_0.97),rgb(243_246_251_/_0.9))]" />
                <div className="relative">
                  <div className="mb-5 flex items-center justify-between border-b border-[var(--color-border)] pb-4">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-widest text-[var(--color-muted-foreground)]">Manager inbox</p>
                      <h3 className="mt-1 text-lg font-semibold text-[var(--color-foreground)]">Action queue</h3>
                    </div>
                    <LayoutDashboard className="h-5 w-5 text-[var(--color-primary-text)]" />
                  </div>
                  <div className="space-y-3">
                    {managerPanelRows.map((item) => (
                      <div key={item.title} className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-4">
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <p className="text-sm font-semibold text-[var(--color-foreground)]">{item.title}</p>
                            <p className="mt-1 text-xs text-[var(--color-muted-foreground)]">{item.meta}</p>
                          </div>
                          <span className={cn("shrink-0 text-xs font-semibold", item.tone)}>{item.status}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </motion.div>
            </div>
          </div>
        </section>

        {/* For Employees Section */}
        <section className="border-b border-[var(--color-border)] bg-[linear-gradient(180deg,#FFFFFF_0%,var(--color-background)_100%)] px-4 py-20 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <div className="grid gap-16 lg:grid-cols-2 lg:items-center">
              <motion.div
                initial={{ opacity: 0, x: -30 }}
                whileInView={{ opacity: 1, x: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.6, delay: 0.1 }}
                className="order-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-card)] p-6 shadow-[0_8px_24px_rgb(10_31_61_/_0.06)] lg:order-1"
              >
                <div className="mb-5 flex items-center justify-between border-b border-[var(--color-border)] pb-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-widest text-[var(--color-muted-foreground)]">Employee home</p>
                    <h3 className="mt-1 text-lg font-semibold text-[var(--color-foreground)]">My workday</h3>
                  </div>
                  <Activity className="h-5 w-5 text-[var(--color-success-text)]" />
                </div>
                <div className="space-y-3">
                  {employeePanelRows.map((item) => (
                    <div key={item.title} className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-4">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <p className="text-sm font-semibold text-[var(--color-foreground)]">{item.title}</p>
                          <p className="mt-1 text-xs text-[var(--color-muted-foreground)]">{item.meta}</p>
                        </div>
                        <span className={cn("shrink-0 text-xs font-semibold", item.tone)}>{item.status}</span>
                      </div>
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
                  Give employees one place to start and finish the day.
                </h2>
                <p className="max-w-xl text-[var(--color-muted-foreground)]">
                  Employees can see what is expected, what is pending, and what has already been recorded.
                </p>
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
                    View employee workspace
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </motion.div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section className="border-b border-[var(--color-border)] bg-[var(--color-background)] px-4 py-20 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5 }}
              className="mb-14 max-w-3xl"
            >
              <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-[var(--color-primary-text)]">Implementation path</p>
              <h2 className="text-3xl font-bold tracking-tight text-[var(--color-foreground)] sm:text-4xl">Set up the office once. Run it every day.</h2>
              <p className="mt-4 text-[var(--color-muted-foreground)]">The workflow is designed for offices: approve the team, define the workplace, then keep the daily record current.</p>
            </motion.div>

            <motion.div
              variants={containerVariants}
              initial="hidden"
              whileInView="visible"
              viewport={{ once: true, margin: "-50px" }}
              className="grid gap-4 md:grid-cols-3"
            >
              {howItWorksSteps.map((step) => (
                <motion.div key={step.title} variants={itemVariants} className="relative rounded-xl border border-[var(--color-border)] bg-[var(--color-card)] p-6 shadow-[0_8px_24px_rgb(10_31_61_/_0.06)]">
                  <div className="mb-5 flex items-center justify-between">
                    <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-[var(--color-primary-border)] bg-[var(--color-primary-muted)] text-[var(--color-primary-text)]">
                      <step.icon className="h-5 w-5" />
                    </div>
                    <div className="text-xs font-semibold uppercase tracking-widest text-[var(--color-muted-foreground)]">{step.step}</div>
                  </div>
                  <h3 className="mb-2 text-lg font-semibold text-[var(--color-foreground)]">{step.title}</h3>
                  <p className="text-sm leading-relaxed text-[var(--color-muted-foreground)]">{step.description}</p>
                </motion.div>
              ))}
            </motion.div>
          </div>
        </section>

        {/* CTA Section */}
        <section className="relative overflow-hidden bg-[var(--color-office-navy)] px-4 py-24 text-white sm:px-6 lg:px-8">
          <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.055)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.055)_1px,transparent_1px)] bg-[size:34px_34px] opacity-70" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_54%_46%_at_50%_42%,rgb(75_134_228_/_0.20),transparent_72%)]" />
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(10_31_61_/_0.10)_0%,rgb(10_31_61_/_0.88)_100%)]" />
          <div className="relative mx-auto grid max-w-7xl gap-12 lg:grid-cols-[1fr_420px] lg:items-center">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5 }}
              className="space-y-6"
            >
              <h2 className="max-w-3xl text-3xl font-bold tracking-tight text-white sm:text-4xl">
                Replace scattered office updates with one accountable daily record.
              </h2>
              <p className="max-w-2xl text-lg text-white/72">
                Start with attendance and approvals, then bring notices, issues, tasks, meetings, and performance tracking into the same workspace.
              </p>
              <div className="flex flex-col gap-3 sm:flex-row">
                <Button size="lg" className="bg-[var(--color-primary-solid)] text-white hover:bg-[var(--color-primary-solid-hover)]" asChild>
                  <Link href="/register">
                    Create workspace
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button variant="outline" size="lg" className="border-white/20 bg-white/10 text-white shadow-none hover:bg-white/16 hover:text-white" asChild>
                  <Link href="mailto:contact@ledgercross.com">Contact sales</Link>
                </Button>
              </div>
            </motion.div>
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.5, delay: 0.1 }}
              className="border-l border-white/14 bg-white/[0.07] p-5 backdrop-blur-sm"
            >
              <p className="mb-4 text-xs font-semibold uppercase tracking-widest text-white/55">Today in review</p>
              <div className="space-y-3">
                {workflowRows.map((row) => (
                  <div key={row.title} className="flex items-center gap-3 border border-white/12 bg-black/20 p-3">
                    <row.icon className="h-4 w-4 text-[var(--color-office-lavender)]" />
                    <div>
                      <p className="text-sm font-medium text-white">{row.title}</p>
                      <p className="text-xs text-white/55">{row.status}</p>
                    </div>
                  </div>
                ))}
              </div>
            </motion.div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="relative overflow-hidden bg-[var(--color-office-navy)] px-4 py-8 text-white sm:px-6 lg:px-8">
        <div className="absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.045)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.045)_1px,transparent_1px)] bg-[size:34px_34px] opacity-55" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_44%_60%_at_50%_0%,rgb(75_134_228_/_0.14),transparent_70%)]" />
        <div className="relative mx-auto max-w-7xl">
          <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
            <Link href="https://ledgercross.com" className="flex items-end gap-8 transition-opacity hover:opacity-85">
              <span className="flex flex-col items-center gap-2">
                <Image src="/office-ledger-icon-v2.png" alt="Office Ledger" width={88} height={88} className="h-[5.5rem] w-[5.5rem] rounded-xl object-contain" />
                <span className="text-base font-medium text-white">Office Ledger</span>
              </span>
              <span className="pb-8 text-sm text-white/35">by</span>
              <span className="flex flex-col items-center gap-2">
                <Image src="/ledgercross-logo.svg" alt="Ledgercross" width={88} height={88} className="h-[5.5rem] w-[5.5rem] object-contain opacity-90" />
                <span className="text-base font-medium text-white">Ledgercross</span>
              </span>
            </Link>
            <div className="flex items-center gap-4">
              <Link href="/login" className="text-sm text-white/58 transition-colors hover:text-white">Log in</Link>
              <Link href="/register" className="text-sm text-white/58 transition-colors hover:text-white">Sign up</Link>
            </div>
          </div>
          <div className="mt-6 pt-6 text-center text-xs text-white/44">
            © {new Date().getFullYear()} Ledgercross. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
}
