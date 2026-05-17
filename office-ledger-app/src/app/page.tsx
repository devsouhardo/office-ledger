"use client";

import Image from "next/image";
import Link from "next/link";
import { 
  ArrowRight, 
  BadgeCheck, 
  ClipboardCheck, 
  CalendarDays, 
  Bell, 
  ShieldAlert,
  Users,
  MapPin,
  Sparkles
} from "lucide-react";
import { motion, type Variants } from "framer-motion";
import { BrandMark } from "@/components/app/brand-mark";
import { AnimatedImageFrame } from "@/components/AnimatedImageFrame";
import { HeroImage } from "@/components/HeroImage";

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

const features = [
  {
    title: "Attendance",
    description: "Office, remote, late, and leave statuses stay visible for daily planning.",
    icon: ClipboardCheck,
  },
  {
    title: "Schedules",
    description: "Meetings and workspace events sit next to operational work.",
    icon: CalendarDays,
  },
  {
    title: "Notices",
    description: "Important updates reach managers and employees in the same workspace.",
    icon: Bell,
  },
  {
    title: "Issues",
    description: "Feedback and blockers can be logged, reviewed, and resolved with context.",
    icon: ShieldAlert,
  },
];

const howItWorksSteps = [
  {
    title: "1. Invite your team",
    description: "Securely add employees and assign access roles (Manager or Employee) from a single panel.",
    icon: Users,
  },
  {
    title: "2. Set your office",
    description: "Define workspaces, map out available desks, and set location details for your team.",
    icon: MapPin,
  },
  {
    title: "3. Automate daily check-ins",
    description: "Start tracking attendance, tasks, and issues as they happen without scattered handoffs.",
    icon: Sparkles,
  },
];

// Continuous gentle floating animation variants for the main images
const floatAnimationVariants: Variants = {
  float: {
    y: [0, -10, 0], // Gentle up and down motion
    transition: {
      duration: 4,
      repeat: Infinity,
      ease: "easeInOut"
    }
  }
};

// FeatureCardsSection definition
function FeatureCardsSection() {
  return (
    <div className="grid gap-6 sm:grid-cols-2 max-w-4xl mx-auto">
      {features.map((feature, index) => {
        const isEven = index % 2 === 0;
        const initialX = isEven ? -100 : 100;

        return (
          <motion.div
            key={feature.title}
            initial={{ opacity: 0, x: initialX }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, margin: "-50px" }}
            transition={{
              duration: 0.6,
              ease: "easeOut",
              delay: index * 0.15,
            }}
            whileHover={{ y: -5 }} // Lifts the whole card slightly on hover
          >
            <Link 
              href="/register"
              className="group flex h-full items-start gap-4 rounded-2xl bg-white/60 p-6 shadow-sm ring-1 ring-slate-900/5 backdrop-blur-sm transition-all duration-300 hover:bg-white/90 hover:shadow-[0_0_30px_-5px_rgba(16,198,168,0.4)] hover:ring-[#10c6a8]/50"
            >
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#10c6a8] text-white shadow-inner transition-transform duration-300 group-hover:scale-110">
                <feature.icon className="h-6 w-6" />
              </div>
              <div>
                <h3 className="font-display text-lg font-bold text-slate-950 transition-colors group-hover:text-[#00C2A7]">
                  {feature.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  {feature.description}
                </p>
              </div>
            </Link>
          </motion.div>
        );
      })}
    </div>
  );
}

export default function LandingPage() {
  return (
    <div 
      className="min-h-screen text-slate-950 relative"
      style={{
        backgroundImage: 'url(/bg2.jpg)',
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        backgroundAttachment: 'fixed',
      }}
    >
      <div className="relative z-10">
        <header className="border-b border-slate-200 bg-white/80 backdrop-blur shadow-sm">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
            <BrandMark />
            <nav className="flex items-center gap-2">
              <motion.div whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}>
                <Link
                  href="/login"
                  className="inline-block rounded-lg bg-[#ddedea] px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-950"
                >
                  Log in
                </Link>
              </motion.div>
              <motion.div whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}>
                <Link
                  href="/register"
                  className="inline-block rounded-lg bg-[#10c6a8] px-4 py-2 text-sm font-semibold text-[#143b32] shadow-sm transition-colors hover:bg-teal-200"
                >
                  Sign up
                </Link>
              </motion.div>
            </nav>
          </div>
        </header>

        <main>
          <section className="relative isolate min-h-[72vh] overflow-hidden">
            <HeroImage
              src="/office1.svg"
              alt="Bright office workspace with shared desks"
            />
            <div className="absolute inset-0 z-10 bg-[linear-gradient(90deg,rgba(10,40,45,0.58)_0%,rgba(8,35,40,0.48)_45%,rgba(3,20,25,0.30)_100%)]" />
            <div className="relative z-20 mx-auto flex min-h-[72vh] max-w-7xl items-center px-4 py-16 sm:px-6 lg:px-8">
              <div className="max-w-3xl space-y-8 text-white">
                <motion.div 
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.6, delay: 0.2, ease: "easeOut" }}
                  className="inline-flex items-center gap-2 rounded-lg border border-yellow-100 bg-white/15 px-3 py-2 text-xs font-semibold uppercase text-cyan-100 backdrop-blur"
                >
                  <BadgeCheck className="h-4 w-4" />
                  Office operations ledger
                </motion.div>
                <div className="space-y-5">
                  <motion.h1 
                    initial={{ opacity: 0, y: 25 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.7, delay: 0.3, ease: "easeOut" }}
                    className="font-display text-4xl text-[#E1FFE7] font-bold leading-tight sm:text-5xl lg:text-6xl"
                  >
                    One workspace for managers and employees to stay aligned.
                  </motion.h1>
                  <motion.p 
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.6, delay: 0.4, ease: "easeOut" }}
                    className="max-w-2xl text-base leading-7 text-cyan-100 sm:text-lg"
                  >
                    Office Ledger keeps attendance, schedules, task progress, notices, and issue tracking in a shared flow built for daily office work.
                  </motion.p>
                </div>
                <motion.div 
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.6, delay: 0.5, ease: "easeOut" }}
                  className="flex flex-wrap items-center gap-3"
                >
                  <motion.div whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}>
                    <Link
                      href="/login"
                      className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#10c6a8] px-5 py-3 text-sm font-bold text-[#143b32] transition-colors hover:bg-teal-200"
                    >
                      Log in
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </motion.div>
                  <motion.div whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}>
                    <Link
                      href="/register"
                      className="inline-flex items-center justify-center rounded-lg border border-white/45 bg-white/10 px-5 py-3 text-sm font-bold text-white backdrop-blur transition-colors hover:bg-white/20"
                    >
                      Sign up
                    </Link>
                  </motion.div>
                </motion.div>
              </div>
            </div>
          </section>

          <section className="px-4 py-16 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-7xl space-y-20">
              <div className="grid gap-12 lg:grid-cols-2 items-center">
                <motion.div 
                  initial={{ opacity: 0, x: -30 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true, margin: "-100px" }}
                  transition={{ duration: 0.6, ease: "easeOut" }}
                  className="space-y-5"
                >
                  <p className="text-xs font-bold uppercase text-[#927167]">For managers</p>
                  <h2 className="font-display text-3xl font-bold text-slate-950">Run the office from a clear command center.</h2>
                  <ul className="mt-5 space-y-3 text-base leading-7 text-slate-700">
                    {managerHighlights.map((item) => (
                      <li key={item} className="flex gap-3">
                        <span className="mt-1 h-3 w-3 shrink-0 rounded-full bg-teal-600" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                  <motion.div 
                    whileHover={{ scale: 1.05 }} 
                    whileTap={{ scale: 0.95 }}
                    className="mt-8 inline-block"
                  >
                    <Link href="/login?role=manager" className="inline-flex items-center gap-2 rounded-lg bg-slate-950 px-6 py-3 text-sm font-bold text-white transition-colors hover:bg-slate-800">
                      Login as manager
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </motion.div>
                </motion.div>
                
                <AnimatedImageFrame 
                  src="/office.svg" 
                  alt="Office workspace" 
                  imageName="office"
                  variants={floatAnimationVariants}
                  animate="float"
                  initial={{ opacity: 0, x: 40 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true, margin: "-100px" }}
                  transition={{ 
                    duration: 0.7, 
                    delay: 0.2, 
                    type: "spring", 
                    stiffness: 100, 
                    damping: 15 
                  }}
                />
              </div>

              <div className="grid gap-12 lg:grid-cols-2 items-center">
                <AnimatedImageFrame 
                  src="/office2.svg" 
                  alt="Employee workspace" 
                  imageName="office2"
                  variants={floatAnimationVariants}
                  animate="float"
                  initial={{ opacity: 0, x: -40 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true, margin: "-100px" }}
                  transition={{ 
                    duration: 0.7, 
                    delay: 0.2, 
                    type: "spring", 
                    stiffness: 100, 
                    damping: 15 
                  }}
                />
                
                <motion.div 
                  initial={{ opacity: 0, x: 30 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true, margin: "-100px" }}
                  transition={{ duration: 0.6, ease: "easeOut" }}
                  className="space-y-5"
                >
                  <p className="text-xs font-bold uppercase text-[#927167]">For employees</p>
                  <h2 className="font-display text-3xl font-bold text-slate-950">Start the day with the work that matters.</h2>
                  <ul className="mt-5 space-y-3 text-base leading-7 text-slate-700">
                    {employeeHighlights.map((item) => (
                      <li key={item} className="flex gap-3">
                        <span className="mt-1 h-3 w-3 shrink-0 rounded-full bg-cyan-700" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                  <motion.div 
                    whileHover={{ scale: 1.05 }} 
                    whileTap={{ scale: 0.95 }}
                    className="mt-8 inline-block"
                  >
                    <Link href="/login?role=employee" className="inline-flex items-center gap-2 rounded-lg bg-[#10c6a8] px-6 py-3 text-sm font-bold text-[#143b32] transition-colors hover:bg-teal-300">
                      Login as employee
                      <ArrowRight className="h-4 w-4" />
                    </Link>
                  </motion.div>
                </motion.div>
              </div>
            </div>
          </section>

          {/* Dynamic Daily Operations Section */}
          <section className="relative isolate overflow-hidden pt-16 pb-12">
            <motion.div
              animate={{
                scale: [1, 1.15, 1],
                rotate: [0, 90, 0],
                opacity: [0.3, 0.5, 0.3],
              }}
              transition={{
                duration: 20,
                repeat: Infinity,
                ease: "linear",
              }}
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[600px] bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-[#10c6a8]/20 via-[#10c6a8]/5 to-transparent rounded-full blur-3xl -z-10 pointer-events-none"
            />

            <div className="mx-auto max-w-7xl relative z-10 px-4 sm:px-6 lg:px-8">
              <motion.div 
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-100px" }}
                transition={{ duration: 0.6, ease: "easeOut" }}
                className="max-w-2xl mx-auto text-center space-y-4 mb-14"
              >
                <div className="inline-flex items-center justify-center rounded-full border border-teal-200/60 bg-teal-50/50 px-4 py-1.5 text-xs font-bold uppercase tracking-wide text-[#927167] backdrop-blur-sm shadow-sm">
                  What stays connected
                </div>
                <h2 className="font-display text-3xl font-bold text-[#00C2A7] sm:text-4xl">
                  Daily operations without scattered handoffs.
                </h2>
              </motion.div>
              
              <div>
                <FeatureCardsSection />
              </div>
            </div>
          </section>

          {/* NEW SECTION: How It Works */}
          <section className="relative isolate py-20 px-4 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-7xl">
              <motion.div 
                initial={{ opacity: 0, y: 30 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-100px" }}
                transition={{ duration: 0.6, ease: "easeOut" }}
                className="mx-auto max-w-2xl text-center space-y-4 mb-16"
              >
                <h2 className="font-display text-3xl font-bold text-[#10c6a8] sm:text-4xl">
                  Simple Onboarding
                </h2>
                <p className="text-base text-[#927167] sm:text-lg">
                  Visualize the transformation. See how quickly your office moves to a unified ledger.
                </p>
              </motion.div>

              <div className="relative mx-auto max-w-5xl">
                {/* Connecting Line (Desktop Only) */}
                <div className="hidden md:block absolute top-12 left-[15%] right-[15%] h-0.5 bg-gradient-to-r from-transparent via-[#10c6a8]/30 to-transparent -z-10" />
                
                <div className="grid gap-10 md:grid-cols-3 md:gap-8 relative">
                  {howItWorksSteps.map((step, index) => (
                    <motion.div
                      key={step.title}
                      initial={{ opacity: 0, y: 40 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, margin: "-50px" }}
                      transition={{ duration: 0.6, delay: index * 0.2, ease: "easeOut" }}
                      className="relative flex flex-col items-center text-center group"
                    >
                      <div className="mb-6 flex h-24 w-24 items-center justify-center rounded-full bg-white/60 shadow-sm ring-1 ring-slate-900/5 backdrop-blur-sm transition-all duration-300 group-hover:bg-white/90 group-hover:shadow-[0_0_30px_-5px_rgba(16,198,168,0.4)] group-hover:ring-[#10c6a8]/50 group-hover:-translate-y-2">
                        <step.icon className="h-10 w-10 text-[#10c6a8] transition-transform duration-300 group-hover:scale-110" />
                      </div>
                      <h3 className="font-display text-xl font-bold text-slate-950 mb-3">
                        {step.title}
                      </h3>
                      <p className="text-sm leading-relaxed text-slate-600 max-w-[280px]">
                        {step.description}
                      </p>
                    </motion.div>
                  ))}
                </div>
              </div>
            </div>
          </section>

          <section className="relative isolate mt-8 pt-8 pb-10 px-4 sm:px-6 lg:px-8">
            <div className="absolute top-0 left-0 w-full overflow-hidden leading-none transform -translate-y-full">
              <svg 
                viewBox="0 0 1440 48" 
                preserveAspectRatio="none" 
                className="relative block w-full h-[20px] sm:h-[30px]"
              >
                <path 
                  d="M0,24 C480,-24 960,72 1440,24 L1440,48 L0,48 Z" 
                  className="fill-[#10c6a8]/15"
                />
              </svg>
            </div>
            
            <div className="absolute inset-0 -z-10 bg-gradient-to-br from-[#10c6a8]/15 via-[#0f848a]/10 to-slate-950/5" />
            
            <div className="mx-auto max-w-3xl text-center space-y-2">
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.6 }}
                className="space-y-1"
              >
                <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#10c6a8]">
                  Ready to unify your office?
                </h2>
                <p className="text-base text-[#927167]">
                  Join dozens of modern teams already using Office Ledger.
                </p>
              </motion.div>
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ duration: 0.6, delay: 0.1 }}
                className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2"
              >
                <motion.div whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}>
                  <Link
                    href="/register"
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#10c6a8] px-6 py-2.5 text-sm font-bold text-[#143b32] shadow-sm transition-colors hover:bg-teal-300 hover:shadow-md"
                  >
                    Sign Up
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </motion.div>
                <motion.div whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }}>
                  <Link
                    href="mailto:contact@ledgercross.com"
                    className="inline-flex items-center justify-center gap-2 rounded-lg border-2 border-teal-200 bg-teal-200 px-6 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-slate-50"
                  >
                    Contact Sales
                  </Link>
                </motion.div>
              </motion.div>
            </div>
          </section>

          <footer className="border-t border-slate-200 bg-black px-4 py-3 sm:px-6 lg:px-8">
            <div className="mx-auto max-w-7xl">
              <div className="flex flex-col items-center justify-center space-y-2">
                <div className="bg-black rounded-lg p-2">
                  <img
                    src="/ledgercross-logo.svg"
                    alt="Ledgercross Logo"
                    width={40}
                    height={40}
                    className="h-9 w-10"
                  />
                </div>
                <p className="text-xs font-semibold text-[#10c6a8] text-center">A product of Ledgercross</p>
              </div>
            </div>
          </footer>
        </main>
      </div>
    </div>
  );
}

