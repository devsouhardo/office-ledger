"use client";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { TrendingUp } from "lucide-react";
import { SectionCard } from "@/components/app/ui";

interface AttendanceEntry {
  day: string;
  logged: number;
  score: number;
  status: string;
}

function EmptyChart({ message }: { message: string }) {
  return <div className="flex h-full items-center justify-center px-6 text-center text-sm leading-6 text-slate-500">{message}</div>;
}

export default function EmployeePersonalAnalytics({
  attendanceTrend,
}: {
  attendanceTrend: AttendanceEntry[];
}) {
  const hasAttendance = attendanceTrend.some((entry) => entry.logged > 0);

  return (
    <>
      <SectionCard
        title="My attendance record"
        description="Your own check-ins for the last seven days."
        action={
          <div className="inline-flex items-center gap-2 rounded-full bg-cyan-50 px-3 py-1 text-xs font-semibold uppercase tracking-[0.22em] text-cyan-700">
            <TrendingUp className="h-3.5 w-3.5" />
            Personal
          </div>
        }
      >
        <div className="h-[280px] w-full min-w-0">
          {hasAttendance ? (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={attendanceTrend} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                <defs>
                  <linearGradient id="personalAttendanceFill" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="5%" stopColor="#0891b2" stopOpacity={0.34} />
                    <stop offset="95%" stopColor="#0891b2" stopOpacity={0.04} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fill: "#64748b", fontSize: 12 }} />
                <YAxis
                  domain={[0, 1]}
                  ticks={[0, 0.5, 1]}
                  tickFormatter={(value) => (value === 1 ? "Logged" : value === 0.5 ? "Partial" : "None")}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: "#64748b", fontSize: 12 }}
                />
                <Tooltip
                  formatter={(_value, name, item) => [
                    item.payload.status,
                    name === "score" ? "Status" : "Record",
                  ]}
                  contentStyle={{
                    borderRadius: 16,
                    border: "1px solid #e2e8f0",
                    background: "rgba(255,255,255,0.96)",
                    boxShadow: "0 18px 40px -24px rgba(15,23,42,0.45)",
                  }}
                />
                <Area type="monotone" dataKey="score" stroke="#0e7490" strokeWidth={3} fill="url(#personalAttendanceFill)" />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <EmptyChart message="No personal attendance records are available yet. Check in from Attendance to start building your history." />
          )}
        </div>
      </SectionCard>
    </>
  );
}
