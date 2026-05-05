"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { TrendingUp } from "lucide-react";
import { SectionCard } from "@/components/app/ui";

interface TrendEntry {
  day: string;
  attendance: number;
  target: number;
}

interface MixEntry {
  name: string;
  value: number;
  fill: string;
}

export default function CommandCenterAnalytics({
  attendanceTrend,
  operationsMix,
}: {
  attendanceTrend: TrendEntry[];
  operationsMix: MixEntry[];
}) {
  return (
    <>
      <div className="grid gap-6 xl:grid-cols-[1.3fr_0.9fr]">
        <SectionCard
          title="Attendance momentum"
          description="A rolling seven-day view of workforce activity against your current target."
          className="border-[#aaddee] bg-[linear-gradient(180deg,rgba(212,238,247,0.96)_0%,rgba(240,239,246,0.92)_100%)]"
          action={
            <div className="inline-flex items-center gap-2 rounded-full bg-[#d4eef7] px-3 py-1 text-xs font-semibold uppercase tracking-[0.22em] text-[#196680]">
              <TrendingUp className="h-3.5 w-3.5" />
              Live trend
            </div>
          }
        >
          <div className="h-[300px] w-full min-w-0 rounded-[24px] border border-[#aaddee] bg-[#f8fcfe] px-3 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={attendanceTrend} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="attendanceFill" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="5%" stopColor="#14b8a6" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#14b8a6" stopOpacity={0.04} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fill: "#64748b", fontSize: 12 }} />
                <YAxis tickLine={false} axisLine={false} tick={{ fill: "#64748b", fontSize: 12 }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: 16,
                    border: "1px solid #e2e8f0",
                    background: "rgba(255,255,255,0.96)",
                    boxShadow: "0 18px 40px -24px rgba(15,23,42,0.45)",
                  }}
                />
                <Area type="monotone" dataKey="target" stroke="#94a3b8" strokeDasharray="5 5" fill="transparent" />
                <Area type="monotone" dataKey="attendance" stroke="#0f766e" strokeWidth={3} fill="url(#attendanceFill)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard
          title="Operations mix"
          description="How today’s activity is distributed across attendance modes."
          className="border-[#75eaf0] bg-[linear-gradient(180deg,rgba(232,252,253,0.97)_0%,rgba(234,247,251,0.92)_100%)]"
        >
          <div className="h-[300px] w-full min-w-0 rounded-[24px] border border-[#a3f1f5] bg-[#f6feff] px-3 py-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.92)]">
            {operationsMix.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-slate-500">No attendance records yet.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Tooltip
                    contentStyle={{
                      borderRadius: 16,
                      border: "1px solid #e2e8f0",
                      background: "rgba(255,255,255,0.96)",
                    }}
                  />
                  <Pie data={operationsMix} dataKey="value" nameKey="name" innerRadius={64} outerRadius={92} paddingAngle={3}>
                    {operationsMix.map((entry) => (
                      <Cell key={entry.name} fill={entry.fill} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {operationsMix.map((entry) => (
              <div key={entry.name} className="flex items-center justify-between rounded-2xl border border-white/80 bg-white/78 px-3 py-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.92)]">
                <span className="flex items-center gap-2 text-sm font-medium text-slate-700">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: entry.fill }} />
                  {entry.name}
                </span>
                <span className="text-sm font-semibold text-slate-900">{entry.value}</span>
              </div>
            ))}
          </div>
        </SectionCard>
      </div>
    </>
  );
}
