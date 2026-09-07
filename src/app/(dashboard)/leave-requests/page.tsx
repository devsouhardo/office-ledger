"use client";

import { CalendarDays, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  EmptyState,
  InlineAlert,
  ListSkeleton,
  MetricStrip,
  PageContainer,
  PageHeader,
  RoleLoadingState,
  SectionCard,
  StatusBadge,
} from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAppSession as useSession } from "@/lib/use-app-session";
import { INBOX_REALTIME_EVENT } from "@/lib/use-realtime-sync";
import { cn } from "@/lib/utils";

type Tab = "full" | "half";
type StatusFilter = "pending" | "approved" | "rejected" | "all";
type LeaveRequest = {
  _id: string;
  userName: string;
  requestKind: "full_day_leave" | "half_day_request";
  leaveType?: string;
  startDate?: string;
  endDate?: string;
  date?: string;
  halfDayPeriod?: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  requestedDays: number;
  createdAt?: string;
};

const statusTone = { pending: "warning", approved: "success", rejected: "danger" } as const;

function describeRequest(item: LeaveRequest) {
  if (item.requestKind === "half_day_request") {
    return `Half-day: ${item.date ?? "—"} (${(item.halfDayPeriod ?? "first_half").replace("_", " ")})`;
  }
  return `${item.leaveType ?? "Leave"} leave: ${item.startDate ?? "—"} to ${item.endDate ?? "—"}`;
}

function formatRequestedAt(value?: string) {
  if (!value) return null;
  return new Date(value).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function LeaveRequestsPage() {
  const { data: session, status: sessionStatus } = useSession();
  const role = session?.user?.effectiveRole ?? session?.user?.role;
  const isEmployee = role === "employee";
  const isManager = role === "manager" || role === "superadmin";
  const [tab, setTab] = useState<Tab>("full");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("pending");
  const [items, setItems] = useState<LeaveRequest[]>([]);
  const [leaveBalance, setLeaveBalance] = useState<{
    year: number;
    sick: { used: number; allowance: number; remaining: number };
    casual: { used: number; allowance: number; remaining: number };
  } | null>(null);
  const [initialLoading, setInitialLoading] = useState(true);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    leaveType: "sick",
    startDate: "",
    endDate: "",
    date: "",
    halfDayPeriod: "first_half",
    reason: "",
  });

  const load = useCallback(async () => {
    if (!role) return;
    try {
      const response = await fetch(`/api/leave-requests${isManager ? "?scope=workspace" : ""}`, {
        cache: "no-store",
      });
      if (response.ok) {
        const data = await response.json();
        setItems(data.leaveRequests ?? []);
        setLeaveBalance(data.leaveBalance ?? null);
        setLoadError(false);
      } else {
        setLoadError(true);
      }
    } catch {
      setLoadError(true);
    } finally {
      setInitialLoading(false);
    }
  }, [isManager, role]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    const reload = () => void load();
    window.addEventListener(INBOX_REALTIME_EVENT, reload);
    return () => window.removeEventListener(INBOX_REALTIME_EVENT, reload);
  }, [load]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    setSuccessMessage("");
    setSaving(true);
    const body =
      tab === "full"
        ? {
            requestKind: "full_day_leave",
            leaveType: form.leaveType,
            startDate: form.startDate,
            endDate: form.endDate,
            reason: form.reason,
          }
        : {
            requestKind: "half_day_request",
            date: form.date,
            halfDayPeriod: form.halfDayPeriod,
            reason: form.reason,
          };
    try {
      const response = await fetch("/api/leave-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (!response.ok) setError(data.error || "Failed to submit request.");
      else {
        setForm({
          leaveType: "sick",
          startDate: "",
          endDate: "",
          date: "",
          halfDayPeriod: "first_half",
          reason: "",
        });
        setSuccessMessage("Request submitted successfully.");
        await load();
      }
    } catch {
      setError("Failed to submit request.");
    } finally {
      setSaving(false);
    }
  };

  const review = async (requestId: string, action: "approve" | "reject") => {
    setReviewingId(requestId);
    setError("");
    try {
      const response = await fetch(`/api/leave-requests/${requestId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          reviewNote: action === "reject" ? "Request rejected by manager." : "",
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Failed to review request.");
        return;
      }
      await load();
    } catch {
      setError("Failed to review request.");
    } finally {
      setReviewingId(null);
    }
  };

  const filtered = useMemo(
    () =>
      items.filter((item) => {
        const kindOk =
          tab === "full"
            ? item.requestKind === "full_day_leave"
            : item.requestKind === "half_day_request";
        const statusOk = statusFilter === "all" || item.status === statusFilter;
        return kindOk && statusOk;
      }),
    [items, tab, statusFilter],
  );

  if (sessionStatus === "loading" || !role) {
    return (
      <RoleLoadingState
        title="Loading leave requests"
        description="Checking your workspace role."
      />
    );
  }

  const selectClass =
    "flex h-9 w-full rounded-md border border-[var(--color-input)] bg-[var(--color-card)] px-3 py-1 text-base shadow-sm sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]";

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Leave Requests"
        title={isEmployee ? "Request leave or half-day" : "Review leave and half-day requests"}
        description={
          isEmployee
            ? "Full-day leave affects sick/casual balance. Half-day requests adjust attendance only."
            : "Review employee requests. Organization owners and managers do not submit leave requests for themselves."
        }
        actions={
          <Button variant="outline" size="sm" onClick={() => void load()}>
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </Button>
        }
      />

      <div className="flex flex-wrap gap-2">
        <Button
          variant={tab === "full" ? "default" : "outline"}
          size="sm"
          onClick={() => setTab("full")}
        >
          Full-day leave
        </Button>
        <Button
          variant={tab === "half" ? "default" : "outline"}
          size="sm"
          onClick={() => setTab("half")}
        >
          Half-day requests
        </Button>
      </div>

      {isEmployee && leaveBalance && (
        <MetricStrip
          metrics={[
            {
              label: `Sick leave remaining (${leaveBalance.year})`,
              value: `${leaveBalance.sick.remaining}/${leaveBalance.sick.allowance}`,
              tone: "info",
            },
            {
              label: `Casual leave remaining (${leaveBalance.year})`,
              value: `${leaveBalance.casual.remaining}/${leaveBalance.casual.allowance}`,
              tone: "info",
            },
          ]}
        />
      )}

      {isManager && items.length > 0 && (
        <MetricStrip
          metrics={[
            {
              label: "Pending",
              value: items.filter((i) => i.status === "pending").length,
              tone: "warning",
            },
            {
              label: "Approved",
              value: items.filter((i) => i.status === "approved").length,
              tone: "success",
            },
            {
              label: "Rejected",
              value: items.filter((i) => i.status === "rejected").length,
              tone: "danger",
            },
            { label: "Total", value: items.length, tone: "muted" },
          ]}
        />
      )}

      {isEmployee ? (
        <SectionCard
          title={tab === "full" ? "Request full-day leave" : "Request half-day"}
          description={
            tab === "full"
              ? "Sick/casual leave counts against yearly balance."
              : "Half-day request counts as present with half-day performance impact."
          }
        >
          <form onSubmit={submit} className="space-y-4">
            {tab === "full" ? (
              <div className="grid gap-4 md:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="leave-type">Leave type</Label>
                  <select
                    id="leave-type"
                    className={selectClass}
                    value={form.leaveType}
                    onChange={(e) => setForm({ ...form, leaveType: e.target.value })}
                  >
                    <option value="sick">Sick</option>
                    <option value="casual">Casual</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="start-date">Start date</Label>
                  <Input
                    id="start-date"
                    type="date"
                    value={form.startDate}
                    onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="end-date">End date</Label>
                  <Input
                    id="end-date"
                    type="date"
                    value={form.endDate}
                    onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                  />
                </div>
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="hd-date">Date</Label>
                  <Input
                    id="hd-date"
                    type="date"
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="half-period">Half</Label>
                  <select
                    id="half-period"
                    className={selectClass}
                    value={form.halfDayPeriod}
                    onChange={(e) => setForm({ ...form, halfDayPeriod: e.target.value })}
                  >
                    <option value="first_half">First half</option>
                    <option value="second_half">Second half</option>
                  </select>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="reason">Reason</Label>
              <Textarea
                id="reason"
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                className="min-h-[5rem]"
              />
            </div>

            {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}
            {successMessage ? <InlineAlert tone="success">{successMessage}</InlineAlert> : null}

            <Button disabled={saving}>
              <CalendarDays className="h-4 w-4" />
              {saving ? "Submitting..." : "Submit request"}
            </Button>
          </form>
        </SectionCard>
      ) : (
        <SectionCard
          title="Manager view"
          description="Self-service leave forms are hidden for managers and organization owners."
        >
          <div className="rounded-lg border border-[var(--color-success-border)] bg-[var(--color-success-muted)] p-4 text-sm text-[var(--color-success-text)]">
            Review employee requests below. Your own leave is not tracked here.
          </div>
        </SectionCard>
      )}

      <SectionCard
        title={
          isEmployee
            ? tab === "full"
              ? "Full-day leave history"
              : "Half-day request history"
            : "Workspace requests"
        }
        action={
          <div className="flex flex-wrap gap-1.5">
            {(["pending", "approved", "rejected", "all"] as StatusFilter[]).map((status) => (
              <Button
                key={status}
                size="sm"
                variant={statusFilter === status ? "default" : "outline"}
                className="h-7 px-2.5 text-xs capitalize"
                onClick={() => setStatusFilter(status)}
              >
                {status}
              </Button>
            ))}
          </div>
        }
      >
        {error && !isEmployee ? <InlineAlert tone="danger">{error}</InlineAlert> : null}
        {initialLoading ? (
          <ListSkeleton rows={4} />
        ) : loadError ? (
          <EmptyState
            title="Could not load requests"
            description="Something went wrong while loading requests."
            action={
              <Button size="sm" variant="outline" onClick={() => void load()}>
                <RefreshCw className="h-3.5 w-3.5" />
                Retry
              </Button>
            }
          />
        ) : filtered.length ? (
          <div className="space-y-2.5">
            {filtered.map((item) => {
              const rowStyle = {
                pending: "border-[var(--color-warning-border)] bg-[var(--color-warning-surface)]",
                approved: "border-[var(--color-success-border)] bg-[var(--color-success-surface)]",
                rejected: "border-[var(--color-danger-border)] bg-[var(--color-danger-surface)]",
              }[item.status];
              return (
                <div
                  key={item._id}
                  className={cn("rounded-lg border p-4 transition-all duration-150", rowStyle)}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-[var(--color-foreground)]">
                        {describeRequest(item)}
                      </p>
                      {isManager ? (
                        <p className="text-sm font-bold text-[var(--color-foreground)]">
                          Requested by{" "}
                          <span className="text-[var(--color-primary)]">{item.userName}</span>
                        </p>
                      ) : null}
                      <p className="text-sm text-[var(--color-muted-foreground)]">{item.reason}</p>
                      {isManager && formatRequestedAt(item.createdAt) ? (
                        <p className="text-xs text-[var(--color-muted-foreground)]">
                          Requested on {formatRequestedAt(item.createdAt)}
                        </p>
                      ) : null}
                    </div>
                    <StatusBadge label={item.status} tone={statusTone[item.status]} />
                  </div>
                  {isManager && item.status === "pending" ? (
                    <div className="mt-3 flex gap-2">
                      <Button
                        size="sm"
                        disabled={reviewingId === item._id}
                        onClick={() => void review(item._id, "approve")}
                      >
                        Approve
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={reviewingId === item._id}
                        onClick={() => void review(item._id, "reject")}
                      >
                        Reject
                      </Button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        ) : (
          <EmptyState title="No requests yet" description="Matching requests will appear here." />
        )}
      </SectionCard>
    </PageContainer>
  );
}
