"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  MANAGER_REPORT_PAGE_SIZES,
  MANAGER_TRACKER_STATUS_LABELS,
  type ManagerTrackerStatus,
} from "@/lib/manager-reporting";

const TRACKER_STATUS_STYLES: Record<ManagerTrackerStatus, string> = {
  present: "bg-emerald-100 text-emerald-800",
  late: "bg-amber-100 text-amber-800",
  remote: "bg-sky-100 text-sky-800",
  on_leave: "bg-slate-200 text-slate-700",
  absent: "bg-rose-100 text-rose-700",
};

function getPageWindow(page: number, totalPages: number) {
  const start = Math.max(1, page - 1);
  const end = Math.min(totalPages, start + 2);
  const adjustedStart = Math.max(1, end - 2);

  return Array.from({ length: end - adjustedStart + 1 }, (_, index) => adjustedStart + index);
}

export function formatDateLabel(value: string | null) {
  if (!value) {
    return "—";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return date.toLocaleDateString("en-BD", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function formatTimeLabel(value: string | null) {
  if (!value) {
    return "—";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return date.toLocaleTimeString("en-BD", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDateTimeLabel(value: string | null) {
  if (!value) {
    return "—";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return date.toLocaleString("en-BD", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function getDurationMetrics({
  checkIn,
  checkOut,
  officeEndTime,
}: {
  checkIn: string | null;
  checkOut: string | null;
  officeEndTime: string;
}) {
  if (!checkIn) {
    return {
      totalMinutes: null,
      hoursLabel: "—",
      minutesLabel: "—",
    };
  }

  const checkInTime = new Date(checkIn).getTime();
  if (Number.isNaN(checkInTime)) {
    return {
      totalMinutes: null,
      hoursLabel: "—",
      minutesLabel: "—",
    };
  }

  let resolvedEnd = Number.NaN;
  if (checkOut) {
    resolvedEnd = new Date(checkOut).getTime();
  } else {
    const checkInDate = new Date(checkIn);
    if (!Number.isNaN(checkInDate.getTime()) && /^\d{2}:\d{2}$/.test(officeEndTime)) {
      const [endHour, endMinute] = officeEndTime.split(":").map(Number);
      const endDate = new Date(checkInDate);
      endDate.setHours(endHour, endMinute, 0, 0);
      resolvedEnd = endDate.getTime();
    }
  }

  if (Number.isNaN(resolvedEnd) || resolvedEnd < checkInTime) {
    return {
      totalMinutes: null,
      hoursLabel: "—",
      minutesLabel: "—",
    };
  }

  const totalMinutes = Math.floor((resolvedEnd - checkInTime) / 60000);

  return {
    totalMinutes,
    hoursLabel: (totalMinutes / 60).toFixed(2),
    minutesLabel: String(totalMinutes),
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
    <div className="flex flex-col gap-1">
      <span
        className={`inline-flex w-fit items-center rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.22em] ${TRACKER_STATUS_STYLES[status]}`}
      >
        {MANAGER_TRACKER_STATUS_LABELS[status]}
      </span>
      {approvalRequired && !managerApproved ? (
        <span className="text-[11px] font-semibold text-amber-700">Pending approval</span>
      ) : null}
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
    <div className="flex flex-col gap-4 border-t border-slate-200/70 pt-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-col gap-1 text-sm text-slate-500">
        <span className="font-semibold text-slate-700">
          Showing {startItem}-{endItem} of {totalItems}
        </span>
        <span>Adjust the page size or move through the result set.</span>
      </div>

      <div className="flex flex-col gap-3 sm:items-end">
        <label className="flex items-center gap-2 text-sm font-semibold text-slate-600">
          Page size
          <select
            className="input-control min-w-[96px] py-2 pr-8 text-sm"
            value={pageSize}
            onChange={(event) => onPageSizeChange(Number(event.target.value))}
            disabled={busy}
          >
            {MANAGER_REPORT_PAGE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size} rows
              </option>
            ))}
          </select>
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="cta-secondary px-4 py-2 text-sm"
            onClick={() => onPageChange(page - 1)}
            disabled={busy || page <= 1}
          >
            <ChevronLeft className="h-4 w-4" />
            Prev
          </button>

          {pageWindow.map((entry) => (
            <button
              key={entry}
              type="button"
              className={entry === page ? "cta-primary px-4 py-2 text-sm" : "cta-secondary px-4 py-2 text-sm"}
              onClick={() => onPageChange(entry)}
              disabled={busy}
            >
              {entry}
            </button>
          ))}

          <button
            type="button"
            className="cta-secondary px-4 py-2 text-sm"
            onClick={() => onPageChange(page + 1)}
            disabled={busy || page >= totalPages}
          >
            Next
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
