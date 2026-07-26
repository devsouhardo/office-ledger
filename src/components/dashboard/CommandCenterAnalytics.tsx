"use client";

import { BarChart2, TrendingUp } from "lucide-react";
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
import { SectionCard } from "@/components/app/ui";
import { Badge } from "@/components/ui/badge";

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

const CHART_TOOLTIP_STYLE = {
  borderRadius: 8,
  border: "1px solid var(--color-border)",
  background: "var(--color-card)",
  boxShadow: "0 8px 24px rgb(10 31 61 / 0.10)",
  fontSize: 12,
};

export default function CommandCenterAnalytics({
  attendanceTrend,
  operationsMix,
}: {
  attendanceTrend: TrendEntry[];
  operationsMix: MixEntry[];
}) {
  return (
    <div className="grid gap-5 xl:grid-cols-[1.3fr_0.9fr]">
      <SectionCard
        title="Attendance momentum"
        description="Seven-day workforce activity vs. your target."
        icon={TrendingUp}
        action={
          <Badge variant="success" className="gap-1.5">
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--color-success)] opacity-60" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[var(--color-success)]" />
            </span>
            Live
          </Badge>
        }
      >
        <div className="h-[260px] w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={attendanceTrend} margin={{ top: 8, right: 8, left: -22, bottom: 0 }}>
              <defs>
                <linearGradient id="attendanceFill" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="5%" stopColor="var(--color-chart-1)" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="var(--color-chart-1)" stopOpacity={0.03} />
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
                tickLine={false}
                axisLine={false}
                tick={{ fill: "var(--color-muted-foreground)", fontSize: 11 }}
              />
              <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
              <Area
                type="monotone"
                dataKey="target"
                stroke="var(--color-border)"
                strokeDasharray="5 5"
                fill="transparent"
                strokeWidth={1.5}
              />
              <Area
                type="monotone"
                dataKey="attendance"
                stroke="var(--color-chart-1)"
                strokeWidth={2.5}
                fill="url(#attendanceFill)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </SectionCard>

      <SectionCard
        title="Operations mix"
        description="Attendance distribution for today."
        icon={BarChart2}
      >
        {operationsMix.length === 0 ? (
          <div className="flex h-[260px] items-center justify-center text-sm text-[var(--color-muted-foreground)]">
            No attendance records yet.
          </div>
        ) : (
          <>
            <div className="h-[180px] w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  <Pie
                    data={operationsMix}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={54}
                    outerRadius={76}
                    paddingAngle={3}
                  >
                    {operationsMix.map((entry) => (
                      <Cell key={entry.name} fill={entry.fill} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-3 space-y-1.5">
              {operationsMix.map((entry) => (
                <div key={entry.name} className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2 text-[var(--color-muted-foreground)]">
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: entry.fill }}
                    />
                    {entry.name}
                  </span>
                  <span className="font-semibold text-[var(--color-foreground)]">
                    {entry.value}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </SectionCard>
    </div>
  );
}
