import type { LucideIcon } from "lucide-react";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { BrandMark } from "@/components/app/brand-mark";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/* ─── Layout ──────────────────────────────────────────────── */

export function PageContainer({
  children,
  variant = "narrow",
  className = "",
}: {
  children: ReactNode;
  variant?: "narrow" | "wide";
  className?: string;
}) {
  return (
    <div className={cn("page-container", variant === "wide" && "page-container-wide", className)}>
      {children}
    </div>
  );
}

export function PageActions({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center justify-end gap-2", className)}>{children}</div>
  );
}

export function Stack({
  children,
  gap = "md",
  className = "",
}: {
  children: ReactNode;
  gap?: "sm" | "md" | "lg";
  className?: string;
}) {
  const gapClass = { sm: "gap-3", md: "gap-5", lg: "gap-8" }[gap];
  return <div className={cn("flex flex-col", gapClass, className)}>{children}</div>;
}

type GridCols = 1 | 2 | 3 | 4 | 5 | 6;

const GRID_COL_CLASS: Record<GridCols, string> = {
  1: "grid-cols-1",
  2: "grid-cols-2",
  3: "grid-cols-3",
  4: "grid-cols-4",
  5: "grid-cols-5",
  6: "grid-cols-6",
};

function gridColsClass(prefix: string, cols?: GridCols) {
  return cols ? `${prefix}${GRID_COL_CLASS[cols]}` : "";
}

export function ResponsiveGrid({
  children,
  cols,
  gap = "md",
  className = "",
}: {
  children: ReactNode;
  cols: { default?: GridCols; sm?: GridCols; md?: GridCols; lg?: GridCols; xl?: GridCols };
  gap?: "sm" | "md" | "lg";
  className?: string;
}) {
  const gapClass = { sm: "gap-3", md: "gap-4", lg: "gap-5" }[gap];
  const classes = [
    "grid",
    gapClass,
    gridColsClass("", cols.default ?? 1),
    gridColsClass("sm:", cols.sm),
    gridColsClass("md:", cols.md),
    gridColsClass("lg:", cols.lg),
    gridColsClass("xl:", cols.xl),
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return <div className={classes}>{children}</div>;
}

/* ─── Page Header ─────────────────────────────────────────── */

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  actions?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-[var(--color-navbar-border)] bg-[var(--color-office-navy)] px-5 py-5 sm:px-6 sm:py-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-2xl space-y-1.5">
          {eyebrow ? <p className="text-xs font-medium text-[#9BC1FF]">{eyebrow}</p> : null}
          <h1 className="text-2xl font-semibold tracking-tight text-white text-balance">{title}</h1>
          <p className="text-sm leading-relaxed text-white/80">{description}</p>
        </div>
        {actions ? (
          <div className="flex flex-wrap items-center gap-2 lg:shrink-0">{actions}</div>
        ) : null}
      </div>
    </div>
  );
}

export function PageTitleBar({ title, description }: { title: string; description?: string }) {
  return (
    <div className="space-y-0.5">
      <h2 className="text-base font-semibold text-[var(--color-foreground)]">{title}</h2>
      {description ? (
        <p className="text-sm text-[var(--color-muted-foreground)]">{description}</p>
      ) : null}
    </div>
  );
}

/* ─── Stat Card ───────────────────────────────────────────── */

type StatTone = "brand" | "amber" | "rose" | "sky" | "slate" | "success";

export function StatCard({
  label,
  value,
  icon: Icon,
  tone = "brand",
  featured = false,
  href,
}: {
  label: string;
  value: string;
  icon: LucideIcon;
  tone?: StatTone;
  featured?: boolean;
  href?: string;
}) {
  // Solid colored icon chips for visible color presence.
  const iconStyles: Record<StatTone, string> = {
    brand: "bg-[var(--color-primary)] text-white",
    success: "bg-[var(--color-success)] text-white",
    amber: "bg-[var(--color-warning)] text-white",
    rose: "bg-[var(--color-danger)] text-white",
    sky: "bg-[var(--color-info)] text-white",
    slate: "bg-[var(--color-office-navy)] text-white",
  };

  // Flat white surface for every tone; color is carried only by the
  // icon chip and the value, so the card reads as data, not decoration.
  const valueColor: Record<StatTone, string> = {
    brand: "text-[var(--color-primary-text)]",
    success: "text-[var(--color-success-text)]",
    amber: "text-[var(--color-warning-text)]",
    rose: "text-[var(--color-danger-text)]",
    sky: "text-[var(--color-info-text)]",
    slate: "text-[var(--color-foreground)]",
  };

  // `featured` cards earn a restrained tone-colored ring so exceptions
  // (e.g. a non-zero "Absent" count) stand out against the quiet zeros.
  const featuredRing: Record<StatTone, string> = {
    brand: "ring-1 ring-[var(--color-primary-border)] border-[var(--color-primary-border)]",
    success: "ring-1 ring-[var(--color-success-border)] border-[var(--color-success-border)]",
    amber: "ring-1 ring-[var(--color-warning-border)] border-[var(--color-warning-border)]",
    rose: "ring-1 ring-[var(--color-danger-border)] border-[var(--color-danger-border)]",
    sky: "ring-1 ring-[var(--color-info-border)] border-[var(--color-info-border)]",
    slate: "ring-1 ring-[var(--color-border)] border-[var(--color-border)]",
  };

  const card = (
    <div
      className={cn(
        "h-full rounded-xl border border-[var(--color-border)] bg-[var(--color-card)] p-4 transition-all duration-150",
        href && "card-interactive",
        featured
          ? cn("shadow-[0_1px_2px_rgb(10_31_61_/_0.05)]", featuredRing[tone])
          : "shadow-none",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-[var(--color-muted-foreground)]">{label}</p>
          <p className={cn("text-2xl font-bold tracking-tight tabular-nums", valueColor[tone])}>
            {value}
          </p>
        </div>
        <span
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg shadow-sm",
            iconStyles[tone],
          )}
        >
          <Icon className="h-4 w-4" aria-hidden />
        </span>
      </div>
    </div>
  );

  return href ? (
    <Link
      href={href}
      aria-label={`View details for ${label.toLowerCase()}`}
      className="block h-full rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2"
    >
      {card}
    </Link>
  ) : (
    card
  );
}

/* ─── Section Card ────────────────────────────────────────── */

export function SectionCard({
  title,
  description,
  action,
  children,
  className = "",
  variant = "default",
  icon: Icon,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  variant?: "default" | "featured";
  icon?: LucideIcon;
}) {
  if (variant === "featured") {
    return (
      <div
        className={cn(
          "overflow-hidden rounded-xl border border-[var(--color-primary-border)] bg-[var(--color-card)] shadow-[0_1px_2px_rgb(10_31_61_/_0.04)]",
          className,
        )}
      >
        <div className="flex flex-col gap-3 px-5 pt-5 pb-4 sm:flex-row sm:items-center sm:justify-between border-b border-[var(--color-border)]">
          <div className="flex items-center gap-2.5 min-w-0">
            {Icon ? (
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--color-primary)] text-[var(--color-primary-foreground)]">
                <Icon className="h-3.5 w-3.5" aria-hidden />
              </span>
            ) : null}
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[var(--color-primary-text)]">{title}</h2>
              {description ? (
                <p className="text-xs text-[var(--color-muted-foreground)]">{description}</p>
              ) : null}
            </div>
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
        <div className="p-5">{children}</div>
      </div>
    );
  }

  return (
    <Card className={className}>
      <CardHeader className="pb-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            {Icon ? (
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--color-office-purple)] text-white shadow-sm">
                <Icon className="h-3.5 w-3.5" aria-hidden />
              </span>
            ) : null}
            <div className="min-w-0">
              <h2 className="text-base font-semibold leading-none tracking-tight text-balance text-[var(--color-foreground)]">
                {title}
              </h2>
              {description ? <CardDescription>{description}</CardDescription> : null}
            </div>
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </div>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/* ─── Metric Strip ────────────────────────────────────────── */

type MetricTone = "success" | "warning" | "caution" | "danger" | "info" | "primary" | "muted";

const METRIC_STYLES: Record<
  MetricTone,
  { bg: string; border: string; label: string; value: string }
> = {
  success: {
    bg: "bg-[var(--color-success-surface)]",
    border: "border-[var(--color-success-border)]",
    label: "text-[var(--color-success-text)]",
    value: "text-[var(--color-success-text)]",
  },
  warning: {
    bg: "bg-[var(--color-warning-surface)]",
    border: "border-[var(--color-warning-border)]",
    label: "text-[var(--color-warning-text)]",
    value: "text-[var(--color-warning-text)]",
  },
  caution: {
    bg: "bg-[var(--color-caution-surface)]",
    border: "border-[var(--color-caution-border)]",
    label: "text-[var(--color-caution-text)]",
    value: "text-[var(--color-caution-text)]",
  },
  danger: {
    bg: "bg-[var(--color-danger-surface)]",
    border: "border-[var(--color-danger-border)]",
    label: "text-[var(--color-danger-text)]",
    value: "text-[var(--color-danger-text)]",
  },
  info: {
    bg: "bg-[var(--color-info-surface)]",
    border: "border-[var(--color-info-border)]",
    label: "text-[var(--color-info-text)]",
    value: "text-[var(--color-info-text)]",
  },
  primary: {
    bg: "bg-[var(--color-primary-muted)]",
    border: "border-[var(--color-primary-border)]",
    label: "text-[var(--color-primary-text)]",
    value: "text-[var(--color-primary-text)]",
  },
  muted: {
    bg: "bg-[var(--color-muted)]",
    border: "border-[var(--color-border)]",
    label: "text-[var(--color-muted-foreground)]",
    value: "text-[var(--color-foreground)]",
  },
};

// Static column classes so Tailwind v4 always generates them (dynamic
// `grid-cols-${n}` template strings are not reliably scanned).
const METRIC_GRID_COLS: Record<number, string> = {
  1: "grid-cols-1 sm:grid-cols-1",
  2: "grid-cols-2 sm:grid-cols-2",
  3: "grid-cols-3 sm:grid-cols-3",
  4: "grid-cols-2 sm:grid-cols-4",
  5: "grid-cols-2 sm:grid-cols-5",
  6: "grid-cols-3 sm:grid-cols-6",
};

export function MetricStrip({
  metrics,
  className = "",
}: {
  metrics: Array<{
    label: string;
    value: string | number;
    tone?: MetricTone;
    icon?: LucideIcon;
    href?: string;
  }>;
  className?: string;
}) {
  const cols =
    METRIC_GRID_COLS[Math.min(Math.max(metrics.length, 1), 6)] ?? "grid-cols-2 sm:grid-cols-4";
  return (
    <div className={cn("grid gap-2", cols, className)}>
      {metrics.map((m) => {
        const tone = m.tone ?? "muted";
        const s = METRIC_STYLES[tone];
        const Icon = m.icon;
        const metric = (
          <div
            key={m.label}
            className={cn(
              "rounded-lg border px-3 py-2.5",
              s.bg,
              s.border,
              m.href && "card-interactive",
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <p className={cn("text-[11px] font-semibold uppercase tracking-wide", s.label)}>
                {m.label}
              </p>
              {Icon ? <Icon className={cn("h-3 w-3 shrink-0", s.value)} aria-hidden /> : null}
            </div>
            <p className={cn("mt-1 text-xl font-bold tabular-nums", s.value)}>{m.value}</p>
          </div>
        );
        return m.href ? (
          <Link
            key={m.label}
            href={m.href}
            aria-label={`View ${m.label.toLowerCase()} employees`}
            className="block rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-2"
          >
            {metric}
          </Link>
        ) : (
          <div key={m.label}>{metric}</div>
        );
      })}
    </div>
  );
}

/* ─── Stagger Children ────────────────────────────────────── */

export function StaggerChildren({
  children,
  className = "",
  as: Tag = "div",
}: {
  children: ReactNode;
  className?: string;
  as?: "div" | "ul" | "ol";
}) {
  const staggerClasses = [
    "stagger-1",
    "stagger-2",
    "stagger-3",
    "stagger-4",
    "stagger-5",
    "stagger-6",
    "stagger-7",
    "stagger-8",
  ];
  return (
    <Tag className={cn("flex flex-col gap-3", className)}>
      {Array.isArray(children)
        ? children.map((child, i) => (
            <div key={i} className={cn("animate-fade-in-up", staggerClasses[Math.min(i, 7)])}>
              {child}
            </div>
          ))
        : children}
    </Tag>
  );
}

/* ─── Callout Card ────────────────────────────────────────── */

export function CalloutCard({
  tone = "primary",
  title,
  mono = false,
  children,
  action,
  className = "",
}: {
  tone?: MetricTone;
  title?: string;
  mono?: boolean;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  const s = METRIC_STYLES[tone];
  return (
    <div className={cn("rounded-xl border p-4", s.bg, s.border, className)}>
      {title || action ? (
        <div className="mb-3 flex items-center justify-between gap-3">
          {title ? (
            <p className={cn("text-xs font-semibold uppercase tracking-wider", s.label)}>{title}</p>
          ) : null}
          {action}
        </div>
      ) : null}
      <div
        className={cn(
          "text-sm leading-6",
          mono ? "font-mono text-[11px] leading-5 whitespace-pre-wrap" : "",
          s.value,
        )}
      >
        {children}
      </div>
    </div>
  );
}

/* ─── Empty State ─────────────────────────────────────────── */

export function EmptyState({
  title,
  description,
  action,
  icon: Icon,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  icon?: LucideIcon;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[var(--color-primary-border)] bg-[var(--color-primary-muted)]/40 px-6 py-12 text-center">
      {Icon ? (
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--color-primary-muted)] border border-[var(--color-primary-border)]">
          <Icon className="h-5 w-5 text-[var(--color-primary-text)]" />
        </div>
      ) : null}
      <p className="text-sm font-medium text-[var(--color-foreground)]">{title}</p>
      <p className="mt-1 text-sm text-[var(--color-muted-foreground)]">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

/* ─── Skeletons ───────────────────────────────────────────── */

export function PageLoadingSkeleton({
  rows = 4,
  variant = "default",
}: {
  rows?: number;
  variant?: "default" | "splash";
}) {
  if (variant === "splash") {
    return (
      <div className="page-container" role="status" aria-label="Loading workspace">
        <div className="flex min-h-[min(34rem,calc(100dvh-9rem))] items-center justify-center">
          <div className="w-full max-w-lg rounded-2xl border border-[var(--color-border)] bg-[var(--color-card)] px-6 py-8 text-center shadow-[0_18px_55px_rgb(10_31_61_/_0.10)]">
            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-[var(--color-primary-muted)]">
              <div className="loading-orbit relative flex h-14 w-14 items-center justify-center rounded-full border border-[var(--color-primary-border)] bg-[var(--color-card)]">
                <BrandMark
                  compact
                  href="/manager-dashboard"
                  className="pointer-events-none scale-90"
                />
              </div>
            </div>

            <div className="mt-5 space-y-1.5">
              <h1 className="text-xl font-semibold tracking-tight text-[var(--color-foreground)]">
                Preparing your workspace
              </h1>
              <p className="text-sm leading-6 text-[var(--color-muted-foreground)]">
                Syncing attendance, tasks, notices, and workspace settings.
              </p>
            </div>

            <div className="mt-6 grid grid-cols-3 gap-2 text-left">
              {["Session", "Workspace", "Dashboard"].map((label, index) => (
                <div
                  key={label}
                  className="rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/30 px-3 py-2"
                >
                  <span
                    className="loading-dot mb-2 block h-1.5 w-1.5 rounded-full bg-[var(--color-primary)]"
                    style={{ animationDelay: `${index * 0.18}s` } as CSSProperties}
                  />
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">
                    {label}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-6 h-1.5 overflow-hidden rounded-full bg-[var(--color-muted)]">
              <div className="loading-bar h-full rounded-full bg-[var(--color-primary)]" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="page-container" role="status" aria-label="Loading page">
      <div className="space-y-2">
        <Skeleton className="h-3.5 w-20" />
        <Skeleton className="h-7 w-64" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-20 rounded-lg" />
        ))}
      </div>
      <Card>
        <CardContent className="p-4 space-y-3">
          {Array.from({ length: rows }, (_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-2" role="status" aria-label="Loading table">
      <Skeleton className="h-10 w-full" />
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-12 w-full" />
      ))}
    </div>
  );
}

export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3" role="status" aria-label="Loading list">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-16 w-full rounded-lg" />
      ))}
    </div>
  );
}

/* ─── Data Table ──────────────────────────────────────────── */

export function DataTable({
  children,
  hint,
  stickyHeader = true,
  className = "",
}: {
  children: ReactNode;
  hint?: string;
  stickyHeader?: boolean;
  className?: string;
}) {
  return (
    <div className={className}>
      {hint ? (
        <p className="mb-2 text-xs text-[var(--color-muted-foreground)] lg:hidden">{hint}</p>
      ) : null}
      <div className="data-table-frame">
        <div className={cn("data-table-scroll", stickyHeader && "data-table-sticky")}>
          {children}
        </div>
      </div>
    </div>
  );
}

/* ─── Filter Components ───────────────────────────────────── */

export function FilterBar({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/40 p-3 sm:flex-row sm:flex-wrap sm:items-end",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function FilterField({
  label,
  children,
  minWidth = "10rem",
  shrink = false,
  className = "",
}: {
  label: string;
  children: ReactNode;
  minWidth?: string;
  shrink?: boolean;
  className?: string;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is passed in as children
    <label
      className={cn(
        "flex flex-col gap-1.5",
        shrink ? "w-auto" : "w-full sm:w-auto sm:flex-1",
        className,
      )}
      style={{ "--filter-min-w": minWidth } as CSSProperties}
    >
      <span className="text-xs font-medium text-[var(--color-muted-foreground)]">{label}</span>
      {children}
    </label>
  );
}

/* ─── Mobile Table Cards ──────────────────────────────────── */

export function MobileTableCards({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <ul className={cn("list-none space-y-2 md:hidden", className)}>{children}</ul>;
}

export function MobileTableCard({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <li
      className={cn(
        "rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-4",
        className,
      )}
    >
      {children}
    </li>
  );
}

/* ─── Status Badge ────────────────────────────────────────── */

export type StatusTone = "success" | "warning" | "caution" | "danger" | "info" | "muted";

export function StatusBadge({ label, tone = "muted" }: { label: string; tone?: StatusTone }) {
  return <Badge variant={tone}>{label}</Badge>;
}

export function statusToneForLabel(label: string): StatusTone {
  const n = label.toLowerCase();
  if (
    ["approved", "present", "active", "done", "finalized", "resolved", "checked in"].some((k) =>
      n.includes(k),
    )
  )
    return "success";
  if (n.includes("late")) return "caution";
  if (["pending", "review", "open", "needs"].some((k) => n.includes(k))) return "warning";
  if (["rejected", "absent", "blocked", "urgent", "high", "critical"].some((k) => n.includes(k)))
    return "danger";
  if (["remote", "in progress", "half", "info"].some((k) => n.includes(k))) return "info";
  return "muted";
}

/* ─── Confirm Dialog ──────────────────────────────────────── */

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  danger = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <AlertDialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) onCancel();
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel onClick={onCancel}>{cancelLabel}</AlertDialogCancel>
          <AlertDialogAction
            onClick={(event) => {
              event.preventDefault();
              onConfirm();
            }}
            className={
              danger
                ? "bg-[var(--color-danger)] text-[var(--color-danger-foreground)] hover:bg-[var(--color-danger)]/90"
                : ""
            }
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/* ─── Auth Layout ─────────────────────────────────────────── */

export function AuthLayout({
  title,
  description,
  children,
  footer,
  variant = "default",
}: {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
  variant?: "default" | "navy";
}) {
  const isNavy = variant === "navy";

  return (
    <div className={cn("auth-page", isNavy && "auth-page-navy")}>
      <div className="w-full max-w-md animate-fade-in-up">
        <div className="mb-8 flex flex-col items-center text-center">
          <BrandMark href="/" className={isNavy ? "text-white" : undefined} />
          <h1
            className={cn(
              "mt-6 text-2xl font-semibold tracking-tight",
              isNavy ? "text-white" : "text-[var(--color-foreground)]",
            )}
          >
            {title}
          </h1>
          <p
            className={cn(
              "mt-2 text-sm",
              isNavy ? "text-white/68" : "text-[var(--color-muted-foreground)]",
            )}
          >
            {description}
          </p>
        </div>
        <Card
          className={cn(
            "shadow-lg shadow-[var(--color-primary)]/8",
            isNavy && "border-white/10 !bg-white/95 shadow-[0_24px_70px_rgb(0_0_0_/_0.28)]",
          )}
        >
          <CardContent className="p-6 sm:p-8">{children}</CardContent>
        </Card>
        {footer ? (
          <div
            className={cn(
              "mt-5 text-center text-sm",
              isNavy ? "text-white/68" : "text-[var(--color-muted-foreground)]",
            )}
          >
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* ─── Role Loading State ──────────────────────────────────── */

export function RoleLoadingState({
  title = "Loading workspace",
  description = "Checking your workspace role before showing the correct tools.",
}: {
  title?: string;
  description?: string;
}) {
  return (
    <PageContainer>
      <PageHeader eyebrow="Workspace" title={title} description={description} />
      <SectionCard title="Preparing view" description="Loading the correct tools for your role.">
        <TableSkeleton rows={3} />
      </SectionCard>
    </PageContainer>
  );
}

/* ─── Inline Alert ────────────────────────────────────────── */

export function InlineAlert({
  tone = "info",
  children,
}: {
  tone?: "success" | "warning" | "danger" | "info";
  children: ReactNode;
}) {
  const styles = {
    success:
      "bg-[var(--color-success-surface)] border-[var(--color-success-border)] text-[var(--color-success-text)]",
    warning:
      "bg-[var(--color-warning-surface)] border-[var(--color-warning-border)] text-[var(--color-warning-text)]",
    danger:
      "bg-[var(--color-danger-surface)]  border-[var(--color-danger-border)]  text-[var(--color-danger-text)]",
    info: "bg-[var(--color-info-surface)]    border-[var(--color-info-border)]    text-[var(--color-info-text)]",
  }[tone];
  return (
    <div className={cn("rounded-lg border px-4 py-3 text-sm font-medium", styles)}>{children}</div>
  );
}
