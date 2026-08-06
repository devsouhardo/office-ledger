"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  dateTimeInTimeZone,
  formatDateKeyInTimeZone,
  MANAGER_REPORT_PAGE_SIZES,
  MANAGER_TRACKER_STATUS_LABELS,
  type ManagerTrackerStatus,
} from "@/lib/manager-reporting";
import { cn } from "@/lib/utils";

const TRACKER_STATUS_STYLES: Record<ManagerTrackerStatus, string> = {
  present: "bg-[var(--color-success-muted)] text-[var(--color-success-text)]",
  late: "bg-[var(--color-caution-muted)] text-[var(--color-caution-text)]",
  remote: "bg-[var(--color-info-muted)] text-[var(--color-info-text)]",
  on_leave: "bg-[var(--color-muted)] text-[var(--color-muted-foreground)]",
  absent: "bg-[var(--color-danger-muted)] text-[var(--color-danger-text)]",
};

function getPageWindow(page: number, totalPages: number) {
  const start = Math.max(1, page - 1);
  const end = Math.min(totalPages, start + 2);
  const adjustedStart = Math.max(1, end - 2);
  return Array.from({ length: end - adjustedStart + 1 }, (_, i) => adjustedStart + i);
}

export function formatDateLabel(value: string | null, timeZone?: string) {
  if (!value) return "—";
  const isDateKey = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const date = new Date(isDateKey ? `${value}T00:00:00.000Z` : value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-BD", {
    year: "numeric",
    month: "short",
    day: "numeric",
    ...(isDateKey ? { timeZone: "UTC" } : timeZone ? { timeZone } : {}),
  });
}

export function formatTimeLabel(value: string | null, timeZone?: string) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString("en-BD", {
    hour: "2-digit",
    minute: "2-digit",
    ...(timeZone ? { timeZone } : {}),
  });
}

export function formatDateTimeLabel(value: string | null, timeZone?: string) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-BD", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    ...(timeZone ? { timeZone } : {}),
  });
}

export function getDurationMetrics({
  checkIn,
  checkOut,
  officeEndTime,
  timeZone,
}: {
  checkIn: string | null;
  checkOut: string | null;
  officeEndTime: string;
  timeZone: string;
}) {
  if (!checkIn) return { totalMinutes: null, hoursLabel: "—", minutesLabel: "—" };
  const checkInTime = new Date(checkIn).getTime();
  if (Number.isNaN(checkInTime)) return { totalMinutes: null, hoursLabel: "—", minutesLabel: "—" };
  let resolvedEnd = Number.NaN;
  const isInProgress = !checkOut;
  if (checkOut) {
    resolvedEnd = new Date(checkOut).getTime();
  } else {
    const now = Date.now();
    const checkInDate = new Date(checkIn);
    if (!Number.isNaN(checkInDate.getTime())) {
      const attendanceDate = formatDateKeyInTimeZone(checkInDate, timeZone);
      const officeEnd = dateTimeInTimeZone(attendanceDate, officeEndTime, timeZone)?.getTime() ?? NaN;
      resolvedEnd =
        Number.isNaN(officeEnd) || checkInTime > officeEnd ? now : Math.min(now, officeEnd);
    }
  }
  if (Number.isNaN(resolvedEnd) || resolvedEnd < checkInTime)
    return { totalMinutes: null, hoursLabel: "—", minutesLabel: "—", isInProgress };
  const totalMinutes = Number(((resolvedEnd - checkInTime) / 60000).toFixed(2));
  const suffix = isInProgress ? " (in progress)" : "";
  return {
    totalMinutes,
    hoursLabel: (totalMinutes / 60).toFixed(2) + suffix,
    minutesLabel: totalMinutes.toFixed(2) + suffix,
    isInProgress,
  };
}

export function TrackerStatusBadge({
  status,
  managerApproved,
  approvalRequired = status === "late" || status === "remote",
}: {
  status: ManagerTrackerStatus;
  managerApproved: boolean;
  approvalRequired?: boolean;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <span
        className={cn(
          "inline-flex w-fit items-center rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider",
          TRACKER_STATUS_STYLES[status],
        )}
      >
        {MANAGER_TRACKER_STATUS_LABELS[status]}
      </span>
      {approvalRequired && !managerApproved && (
        <span className="text-[11px] text-[var(--color-warning-text)]">Pending approval</span>
      )}
    </div>
  );
}

export function PaginationControls({
  page,
  pageSize,
  totalItems,
  totalPages,
  busy,
  onPageChange,
  onPageSizeChange,
}: {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  busy?: boolean;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextPageSize: number) => void;
}) {
  const pageWindow = getPageWindow(page, totalPages);
  const startItem = totalItems === 0 ? 0 : (page - 1) * pageSize + 1;
  const endItem = Math.min(page * pageSize, totalItems);

  return (
    <div className="flex flex-col gap-4 border-t border-[var(--color-border)] pt-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="space-y-0.5 text-sm">
        <p className="font-medium text-[var(--color-foreground)]">
          Showing {startItem}–{endItem} of {totalItems}
        </p>
        <p className="text-[var(--color-muted-foreground)]">
          Adjust the page size or move through the result set.
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:items-end">
        <label className="flex items-center gap-2 text-sm font-medium text-[var(--color-foreground)]">
          Page size
          <select
            className="h-8 rounded-md border border-[var(--color-input)] bg-[var(--color-card)] px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] disabled:opacity-50"
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            disabled={busy}
          >
            {MANAGER_REPORT_PAGE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size} rows
              </option>
            ))}
          </select>
        </label>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onPageChange(page - 1)}
            disabled={busy || page <= 1}
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Prev
          </Button>
          {pageWindow.map((entry) => (
            <Button
              key={entry}
              type="button"
              size="sm"
              variant={entry === page ? "default" : "outline"}
              onClick={() => onPageChange(entry)}
              disabled={busy}
            >
              {entry}
            </Button>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onPageChange(page + 1)}
            disabled={busy || page >= totalPages}
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
