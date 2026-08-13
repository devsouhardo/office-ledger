"use client";

import { AlertTriangle, CheckCircle2, Clock, RefreshCw, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  EmptyState,
  InlineAlert,
  ListSkeleton,
  PageContainer,
  PageHeader,
  StatusBadge,
} from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { INBOX_REALTIME_EVENT } from "@/lib/use-realtime-sync";
import { cn } from "@/lib/utils";

type InboxItem = {
  id: string;
  sourceType?: string;
  title: string;
  priority: "High" | "Medium" | "Low";
  sourceHref: string;
  meta?: string;
  actions: string[];
  member?: {
    name?: string;
    employeeId?: string;
    department?: string;
    designation?: string;
    email?: string;
  };
};
type InboxData = {
  needsDecision: InboxItem[];
  needsReview: InboxItem[];
  dailyExceptions: InboxItem[];
};
type RawInboxItem = Partial<InboxItem> & {
  description?: string;
  status?: string;
  createdAt?: string;
  actions?: string[];
};
type RawInboxPayload = Partial<InboxData> & { items?: RawInboxItem[] };
type InboxSectionKey = keyof InboxData;

const ACTION_LABELS: Record<string, string> = {
  approve: "Approve",
  reject: "Reject",
  approve_remote: "Approve remote",
  reject_remote: "Reject remote",
  excuse_late: "Mark excused",
  keep_late: "Keep as late",
  review_missing_checkout: "Mark reviewed",
  resolve: "Resolve",
  review: "Mark reviewing",
};

function priorityTone(priority: InboxItem["priority"]) {
  return priority === "High" ? "danger" : priority === "Medium" ? "warning" : "muted";
}

function sourceHref(item: RawInboxItem) {
  if (item.sourceHref) return item.sourceHref;
  if (item.sourceType === "membership") return "/employees";
  if (item.sourceType === "leave_request" || item.sourceType === "half_day_request")
    return "/leave-requests";
  if (item.sourceType?.startsWith("attendance_")) return "/attendance-tracker";
  if (item.sourceType === "holiday_change_request" || item.sourceType === "holiday_request")
    return "/calendar";
  if (item.sourceType === "complaint") return "/complaints";
  return "/inbox";
}

function priorityFor(item: RawInboxItem): InboxItem["priority"] {
  if (item.priority) return item.priority;
  if (item.sourceType === "membership" || item.sourceType === "holiday_change_request")
    return "High";
  if (item.sourceType?.startsWith("attendance_")) return "Medium";
  return "Low";
}

function fallbackActions(sourceType?: string) {
  if (
    [
      "membership",
      "leave_request",
      "half_day_request",
      "holiday_request",
      "holiday_change_request",
    ].includes(sourceType ?? "")
  )
    return ["approve", "reject"];
  if (sourceType === "attendance_remote") return ["approve_remote", "reject_remote"];
  if (sourceType === "attendance_late") return ["excuse_late", "keep_late"];
  if (sourceType === "attendance_missing_checkout") return ["review_missing_checkout"];
  if (sourceType === "complaint") return ["resolve", "review"];
  return [];
}

function normalizeItem(item: RawInboxItem): InboxItem {
  return {
    id: String(item.id ?? crypto.randomUUID()),
    sourceType: item.sourceType,
    title: item.title ?? "Inbox item",
    priority: priorityFor(item),
    sourceHref: sourceHref(item),
    meta: item.meta ?? item.description ?? item.status ?? "Needs review",
    actions: Array.isArray(item.actions) ? item.actions : fallbackActions(item.sourceType),
    member: item.member,
  };
}

function normalizeInboxData(payload: RawInboxPayload): InboxData {
  if (
    Array.isArray(payload.needsDecision) ||
    Array.isArray(payload.needsReview) ||
    Array.isArray(payload.dailyExceptions)
  ) {
    return {
      needsDecision: (payload.needsDecision ?? []).map(normalizeItem),
      needsReview: (payload.needsReview ?? []).map(normalizeItem),
      dailyExceptions: (payload.dailyExceptions ?? []).map(normalizeItem),
    };
  }
  const items = (payload.items ?? []).map(normalizeItem);
  return {
    needsDecision: items.filter((item) =>
      [
        "membership",
        "leave_request",
        "half_day_request",
        "holiday_change_request",
        "holiday_request",
      ].includes(item.sourceType ?? ""),
    ),
    needsReview: items.filter((item) => item.sourceType === "complaint"),
    dailyExceptions: items.filter((item) => item.sourceType?.startsWith("attendance_")),
  };
}

const SECTION_CONFIG = [
  {
    key: "needsDecision",
    label: "Decisions",
    title: "Needs Decision",
    icon: AlertTriangle,
    cardTone: "warning" as const,
  },
  {
    key: "needsReview",
    label: "Reviews",
    title: "Needs Review",
    icon: ShieldAlert,
    cardTone: "info" as const,
  },
  {
    key: "dailyExceptions",
    label: "Exceptions",
    title: "Daily Exceptions",
    icon: Clock,
    cardTone: "danger" as const,
  },
] as const;

function allowedBulkActions(section: InboxSectionKey, selectedItems: InboxItem[]) {
  if (selectedItems.length === 0) return [];
  if (section === "dailyExceptions") {
    const types = new Set(selectedItems.map((item) => item.sourceType));
    if (types.size !== 1) return [];
  }
  return selectedItems.reduce<string[]>((acc, item, index) => {
    if (index === 0) return item.actions;
    return acc.filter((action) => item.actions.includes(action));
  }, []);
}

function ItemCard({
  item,
  busyId,
  onAction,
  cardTone,
  selected,
  onToggleSelected,
}: {
  item: InboxItem;
  busyId: string | null;
  onAction: (item: InboxItem, action: string) => void;
  cardTone?: "warning" | "info" | "danger";
  selected: boolean;
  onToggleSelected: () => void;
}) {
  const toneClass: Record<string, string> = {
    warning: "border-[var(--color-warning-border)] bg-[var(--color-warning-surface)]",
    info: "border-[var(--color-info-border)] bg-[var(--color-info-surface)]",
    danger: "border-[var(--color-danger-border)] bg-[var(--color-danger-surface)]",
  };
  return (
    <Card
      className={cn(
        "card-interactive",
        cardTone ? toneClass[cardTone] : "",
        selected && "ring-2 ring-[var(--color-primary)]/30",
      )}
    >
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <input
              type="checkbox"
              checked={selected}
              onChange={onToggleSelected}
              className="mt-1 h-4 w-4 rounded border-[var(--color-border)] accent-[var(--color-primary)]"
              aria-label={`Select ${item.title}`}
            />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-sm font-semibold text-[var(--color-foreground)]">{item.title}</p>
              {item.member ? (
                <p className="text-xs text-[var(--color-muted-foreground)]">
                  {item.member.name} · {item.member.employeeId || "No ID"} ·{" "}
                  {item.member.department || "No department"}
                </p>
              ) : null}
              {item.meta ? (
                <p className="text-xs text-[var(--color-muted-foreground)]">{item.meta}</p>
              ) : null}
            </div>
          </div>
          <StatusBadge label={item.priority} tone={priorityTone(item.priority)} />
        </div>

        <div className="mt-3 flex flex-wrap gap-2 pl-7">
          {item.actions.map((action) => (
            <Button
              key={action}
              size="sm"
              variant={
                action.includes("reject") || action === "keep_late" || action === "review"
                  ? "outline"
                  : "default"
              }
              disabled={busyId === item.id || busyId === "bulk"}
              onClick={() => onAction(item, action)}
            >
              {ACTION_LABELS[action] ?? action}
            </Button>
          ))}
          <Button variant="ghost" size="sm" asChild>
            <Link href={item.sourceHref}>Open source</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function BulkToolbar({
  section,
  items,
  selectedItems,
  onSelectAll,
  onClear,
  onBulkAction,
  busy,
}: {
  section: InboxSectionKey;
  items: InboxItem[];
  selectedItems: InboxItem[];
  onSelectAll: () => void;
  onClear: () => void;
  onBulkAction: (action: string) => void;
  busy: boolean;
}) {
  const actions = allowedBulkActions(section, selectedItems);
  const hasMixedExceptions =
    section === "dailyExceptions" &&
    selectedItems.length > 0 &&
    new Set(selectedItems.map((item) => item.sourceType)).size > 1;
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-3">
      <span className="text-xs font-semibold text-[var(--color-muted-foreground)]">
        {selectedItems.length} selected
      </span>
      <Button
        variant="outline"
        size="sm"
        disabled={busy || items.length === 0 || selectedItems.length === items.length}
        onClick={onSelectAll}
      >
        Select all
      </Button>
      <Button
        variant="ghost"
        size="sm"
        disabled={busy || selectedItems.length === 0}
        onClick={onClear}
      >
        Clear
      </Button>
      <div className="h-5 w-px bg-[var(--color-border)]" />
      {actions.map((action) => (
        <Button
          key={action}
          size="sm"
          variant={
            action.includes("reject") || action === "keep_late" || action === "review"
              ? "outline"
              : "default"
          }
          disabled={busy}
          onClick={() => onBulkAction(action)}
        >
          {ACTION_LABELS[action] ?? action} selected
        </Button>
      ))}
      {hasMixedExceptions ? (
        <span className="text-xs text-[var(--color-danger-text)]">
          Select one exception type at a time for bulk actions.
        </span>
      ) : null}
    </div>
  );
}

export default function ManagerInboxPage() {
  const [data, setData] = useState<InboxData>({
    needsDecision: [],
    needsReview: [],
    dailyExceptions: [],
  });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const bulkInProgress = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const response = await fetch("/api/manager/inbox", { cache: "no-store" });
    const payload = await response.json().catch(() => null);
    if (response.ok) {
      const normalized = normalizeInboxData(payload ?? {});
      setData(normalized);
      setSelectedIds((current) => {
        const valid = new Set(
          [
            ...normalized.needsDecision,
            ...normalized.needsReview,
            ...normalized.dailyExceptions,
          ].map((item) => item.id),
        );
        return new Set([...current].filter((id) => valid.has(id)));
      });
    } else {
      setError(payload?.error || "Failed to load inbox.");
    }
    setLoading(false);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    const reload = () => void load();
    window.addEventListener(INBOX_REALTIME_EVENT, reload);
    return () => window.removeEventListener(INBOX_REALTIME_EVENT, reload);
  }, [load]);

  const act = async (item: InboxItem, action: string, reload = true) => {
    setBusyId(item.id);
    setError("");
    try {
      let url = item.sourceHref;
      let body: Record<string, unknown> = { action };
      if (item.sourceType === "membership") url = `/api/memberships/${item.id}`;
      if (item.sourceType === "leave_request") {
        url = `/api/leave-requests/${item.id}`;
        body = {
          action,
          reviewNote: action === "reject" ? "Rejected from Inbox." : undefined,
          rejectionNote: action === "reject" ? "Rejected from Inbox." : undefined,
        };
      }
      if (item.sourceType === "half_day_request") {
        url = `/api/leave-requests/${item.id}`;
        body = {
          action,
          requestKind: "half_day_request",
          reviewNote: action === "reject" ? "Rejected from Inbox." : undefined,
        };
      }
      if (item.sourceType?.startsWith("attendance_")) {
        url = "/api/attendance";
        body = {
          attendanceId: item.id,
          action,
          note: action === "reject_remote" ? "Rejected from Inbox." : undefined,
        };
      }
      if (item.sourceType === "holiday_request" || item.sourceType === "holiday_change_request") {
        url = `/api/office-holidays/requests/${item.id}`;
        body = { action: action === "reject" ? "reject" : "approve" };
      }
      if (item.sourceType === "complaint") {
        url = "/api/complaints";
        body = {
          complaintId: item.id,
          status: action === "resolve" ? "resolved" : "reviewing",
          resolutionNote: action === "resolve" ? "Resolved from Inbox." : undefined,
        };
      }
      const response = await fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.error || "Failed to update item.");
      }
      setSelectedIds((current) => {
        const next = new Set(current);
        next.delete(item.id);
        return next;
      });
      if (reload) await load();
      return { ok: true };
    } catch (err) {
      if (reload) setError(err instanceof Error ? err.message : "Failed to update item.");
      return { ok: false, error: err instanceof Error ? err.message : "Failed to update item." };
    } finally {
      if (!bulkInProgress.current) setBusyId(null);
    }
  };

  const bulkAct = async (items: InboxItem[], action: string) => {
    if (items.length === 0) return;
    const confirmText = `${ACTION_LABELS[action] ?? action} ${items.length} selected item${items.length > 1 ? "s" : ""}?`;
    if (!window.confirm(confirmText)) return;
    setBusyId("bulk");
    setError("");
    bulkInProgress.current = true;
    let failed = 0;
    try {
      for (const item of items) {
        const result = await act(item, action, false);
        if (!result.ok) failed += 1;
      }
    } finally {
      bulkInProgress.current = false;
      setBusyId(null);
    }
    await load();
    if (failed > 0) setError(`${items.length - failed} updated. ${failed} failed.`);
  };

  const toggleSelected = (itemId: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  };

  const total = data.needsDecision.length + data.needsReview.length + data.dailyExceptions.length;

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Inbox"
        title="Things needing attention"
        description="Actions here update the source records directly. Use multi-select for bulk reviews."
        actions={
          <div className="flex items-center gap-2">
            {total > 0 && (
              <span className="inline-flex items-center rounded-full bg-[var(--color-warning-muted)] border border-[var(--color-warning-border)] px-2.5 py-0.5 text-xs font-semibold text-[var(--color-warning-text)]">
                {total} open
              </span>
            )}
            <Button variant="outline" size="sm" onClick={() => void load()}>
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
          </div>
        }
      />

      {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}
      {!loading && !error && total === 0 ? (
        <InlineAlert tone="success">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            Inbox clear. No items need attention right now.
          </span>
        </InlineAlert>
      ) : null}

      {loading ? <ListSkeleton rows={5} /> : null}

      {!loading && (
        <Tabs defaultValue="needsDecision">
          <TabsList>
            {SECTION_CONFIG.map(({ key, label }) => (
              <TabsTrigger key={key} value={key} className="gap-1.5">
                {label}
                {data[key].length > 0 && (
                  <span
                    className={cn(
                      "inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-bold",
                      key === "needsDecision" &&
                        "bg-[var(--color-warning)] text-[var(--color-warning-foreground)]",
                      key === "needsReview" &&
                        "bg-[var(--color-info)] text-[var(--color-info-foreground)]",
                      key === "dailyExceptions" &&
                        "bg-[var(--color-danger)] text-[var(--color-danger-foreground)]",
                    )}
                  >
                    {data[key].length}
                  </span>
                )}
              </TabsTrigger>
            ))}
          </TabsList>

          {SECTION_CONFIG.map(({ key, title, cardTone }) => {
            const items = data[key];
            const selectedItems = items.filter((item) => selectedIds.has(item.id));
            return (
              <TabsContent key={key} value={key}>
                {items.length ? (
                  <>
                    <BulkToolbar
                      section={key}
                      items={items}
                      selectedItems={selectedItems}
                      busy={busyId !== null}
                      onSelectAll={() =>
                        setSelectedIds(
                          (current) => new Set([...current, ...items.map((item) => item.id)]),
                        )
                      }
                      onClear={() =>
                        setSelectedIds(
                          (current) =>
                            new Set(
                              [...current].filter((id) => !items.some((item) => item.id === id)),
                            ),
                        )
                      }
                      onBulkAction={(action) => void bulkAct(selectedItems, action)}
                    />
                    <div className="grid gap-3 md:grid-cols-2">
                      {items.map((item) => (
                        <ItemCard
                          key={`${title}-${item.id}`}
                          item={item}
                          busyId={busyId}
                          onAction={act}
                          cardTone={cardTone}
                          selected={selectedIds.has(item.id)}
                          onToggleSelected={() => toggleSelected(item.id)}
                        />
                      ))}
                    </div>
                  </>
                ) : (
                  <EmptyState
                    title="Nothing here"
                    description="There are no open items in this section."
                  />
                )}
              </TabsContent>
            );
          })}
        </Tabs>
      )}
    </PageContainer>
  );
}
