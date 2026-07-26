"use client";

import { TrendingUp } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { SectionCard } from "@/components/app/ui";
import { Badge } from "@/components/ui/badge";

interface AttendanceEntry {
  day: string;
  logged: number;
  score: number;
  status: string;
}

const CHART_TOOLTIP_STYLE = {
  borderRadius: 8,
  border: "1px solid var(--color-border)",
  background: "var(--color-card)",
  boxShadow: "0 4px 16px oklch(0.3 0.03 264 / 0.12)",
  fontSize: 12,
};

export default function EmployeePersonalAnalytics({
  attendanceTrend,
}: {
  attendanceTrend: AttendanceEntry[];
}) {
  const hasAttendance = attendanceTrend.some((entry) => entry.logged > 0);

  return (
    <SectionCard
      title="My attendance record"
      description="Your check-ins for the last seven days."
      icon={TrendingUp}
      action={
        <Badge variant="info" className="gap-1.5">
          Personal
        </Badge>
      }
    >
      <div className="h-[240px] w-full min-w-0">
        {hasAttendance ? (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={attendanceTrend} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <defs>
                <linearGradient id="personalFill" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="5%" stopColor="var(--color-chart-2)" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="var(--color-chart-2)" stopOpacity={0.03} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="var(--color-border)" strokeDasharray="3 3" vertical={false} />
              <XAxis
                dataKey="day"
                tickLine={false}
                axisLine={false}
                tick={{ fill: "var(--color-muted-foreground)", fontSize: 11 }}
              />
              <YAxis
                domain={[0, 1]}
                ticks={[0, 0.5, 1]}
                tickFormatter={(v) => (v === 1 ? "Logged" : v === 0.5 ? "Partial" : "None")}
                tickLine={false}
                axisLine={false}
                tick={{ fill: "var(--color-muted-foreground)", fontSize: 11 }}
                width={52}
              />
              <Tooltip
                formatter={(_value, name, item) => [
                  item.payload.status,
                  name === "score" ? "Status" : "Record",
                ]}
                contentStyle={CHART_TOOLTIP_STYLE}
              />
              <Area
                type="monotone"
                dataKey="score"
                stroke="var(--color-chart-2)"
                strokeWidth={2.5}
                fill="url(#personalFill)"
              />
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <div className="flex h-full items-center justify-center px-6 text-center text-sm text-[var(--color-muted-foreground)]">
            No personal attendance records yet. Check in to start building your history.
          </div>
        )}
      </div>
    </SectionCard>
  );
}
