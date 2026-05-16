'use client';

import { ClipboardCheck, CalendarClock, BellRing, ShieldAlert } from 'lucide-react';
import { motion } from 'framer-motion';

const featureCards = [
  {
    title: 'Attendance',
    description: 'Office, remote, late, and leave statuses stay visible for daily planning.',
    icon: ClipboardCheck,
  },
  {
    title: 'Schedules',
    description: 'Meetings and workspace events sit next to operational work.',
    icon: CalendarClock,
  },
  {
    title: 'Notices',
    description: 'Important updates reach managers and employees in the same workspace.',
    icon: BellRing,
  },
  {
    title: 'Issues',
    description: 'Feedback and blockers can be logged, reviewed, and resolved with context.',
    icon: ShieldAlert,
  },
];

export function FeatureCardsSection() {
  return (
    <div className="mt-8 space-y-4 w-full">
      {featureCards.map((feature, index) => {
        const Icon = feature.icon;
        // Alternate between left and right: even indices from left, odd from right
        const isEven = index % 2 === 0;
        const initialX = isEven ? -50 : 50;

        return (
          <motion.article
            key={feature.title}
            initial={{ opacity: 0, x: initialX }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, margin: "-50px" }}
            transition={{ duration: 0.6, delay: index * 0.1, ease: "easeOut" }}
            className="icon-hover transition-all duration-300"
          >
            <div className="flex gap-6">
              <div className="flex-shrink-0">
                <span className="feature-icon grid h-11 w-11 place-items-center rounded-lg bg-teal-400 text-teal-800">
                  <Icon className="h-5 w-5" />
                </span>
              </div>
              <div className="flex-grow">
                <h3 className="font-display text-xl font-bold text-slate-950">{feature.title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{feature.description}</p>
              </div>
            </div>
          </motion.article>
        );
      })}
    </div>
  );
}
