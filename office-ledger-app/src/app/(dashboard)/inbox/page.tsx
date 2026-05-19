"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Clock, RefreshCw, ShieldAlert } from "lucide-react";
import { EmptyState, InlineAlert, ListSkeleton, PageHeader, StatusBadge, PageContainer } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

type InboxItem = {
  id: string; sourceType?: string; title: string;
  priority: "High" | "Medium" | "Low"; sourceHref: string;
  meta?: string; member?: { name?: string; employeeId?: string; department?: string; designation?: string; email?: string };
};
type InboxData = { needsDecision: InboxItem[]; needsReview: InboxItem[]; dailyExceptions: InboxItem[] };
type RawInboxItem = Partial<InboxItem> & { description?: string; status?: string; createdAt?: string; actions?: string[] };
type RawInboxPayload = Partial<InboxData> & { items?: RawInboxItem[] };

function priorityTone(priority: InboxItem["priority"]) {
  return priority === "High" ? "danger" : priority === "Medium" ? "warning" : "muted";
}

function sourceHref(item: RawInboxItem) {
  if (item.sourceHref) return item.sourceHref;
  if (item.sourceType === "membership") return "/employees";
  if (item.sourceType === "leave_request" || item.sourceType === "half_day_request") return "/leave-requests";
  if (item.sourceType?.startsWith("attendance_")) return "/attendance-tracker";
  if (item.sourceType === "holiday_change_request" || item.sourceType === "holiday_request") return "/calendar";
  if (item.sourceType === "complaint") return "/complaints";
  return "/inbox";
}

function priorityFor(item: RawInboxItem): InboxItem["priority"] {
  if (item.priority) return item.priority;
  if (item.sourceType === "membership" || item.sourceType === "holiday_change_request") return "High";
  if (item.sourceType?.startsWith("attendance_")) return "Medium";
  return "Low";
}

function normalizeItem(item: RawInboxItem): InboxItem {
  return {
    id: String(item.id ?? crypto.randomUUID()),
    sourceType: item.sourceType,
    title: item.title ?? "Inbox item",
    priority: priorityFor(item),
    sourceHref: sourceHref(item),
    meta: item.meta ?? item.description ?? item.status ?? "Needs review",
    member: item.member,
  };
}

function normalizeInboxData(payload: RawInboxPayload): InboxData {
  if (Array.isArray(payload.needsDecision) || Array.isArray(payload.needsReview) || Array.isArray(payload.dailyExceptions)) {
    return {
      needsDecision: (payload.needsDecision ?? []).map(normalizeItem),
      needsReview: (payload.needsReview ?? []).map(normalizeItem),
      dailyExceptions: (payload.dailyExceptions ?? []).map(normalizeItem),
    };
  }
  const items = (payload.items ?? []).map(normalizeItem);
  return {
    needsDecision: items.filter((item) => ["membership", "leave_request", "half_day_request", "holiday_change_request", "holiday_request"].includes(item.sourceType ?? "")),
    needsReview: items.filter((item) => item.sourceType === "complaint"),
    dailyExceptions: items.filter((item) => item.sourceType?.startsWith("attendance_")),
  };
}

const SECTION_CONFIG = [
  { title: "Needs Decision", icon: AlertTriangle, cardTone: "warning" as const },
  { title: "Needs Review",   icon: ShieldAlert,  cardTone: "info" as const },
  { title: "Daily Exceptions", icon: Clock,      cardTone: "danger" as const },
] as const;

function ItemCard({ item, busyId, onAction, cardTone }: { item: InboxItem; busyId: string | null; onAction: (item: InboxItem, action: string) => void; cardTone?: "warning" | "info" | "danger" }) {
  const type = item.sourceType;
  const toneClass: Record<string, string> = {
    warning: "border-[var(--color-warning-border)] bg-[var(--color-warning-surface)]",
    info:    "border-[var(--color-info-border)] bg-[var(--color-info-surface)]",
    danger:  "border-[var(--color-danger-border)] bg-[var(--color-danger-surface)]",
  };
  return (
    <Card className={cn("card-interactive", cardTone ? toneClass[cardTone] : "")}>
      <CardContent className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-sm font-semibold text-[var(--color-foreground)]">{item.title}</p>
            {item.member ? (
              <p className="text-xs text-[var(--color-muted-foreground)]">
                {item.member.name} · {item.member.employeeId || "No ID"} · {item.member.department || "No department"}
              </p>
            ) : null}
            {item.meta ? <p className="text-xs text-[var(--color-muted-foreground)]">{item.meta}</p> : null}
          </div>
          <StatusBadge label={item.priority} tone={priorityTone(item.priority)} />
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {(type === "membership" || type === "leave_request" || type === "half_day_request" || type === "holiday_request" || type === "holiday_change_request") ? (
            <>
              <Button size="sm" disabled={busyId === item.id} onClick={() => onAction(item, "approve")}>Approve</Button>
              <Button variant="outline" size="sm" disabled={busyId === item.id} onClick={() => onAction(item, "reject")}>Reject</Button>
            </>
          ) : null}
          {type === "attendance_remote" ? (
            <>
              <Button size="sm" disabled={busyId === item.id} onClick={() => onAction(item, "approve_remote")}>Approve remote</Button>
              <Button variant="outline" size="sm" disabled={busyId === item.id} onClick={() => onAction(item, "reject_remote")}>Reject</Button>
            </>
          ) : null}
          {type === "attendance_late" ? (
            <>
              <Button size="sm" disabled={busyId === item.id} onClick={() => onAction(item, "excuse_late")}>Mark excused</Button>
              <Button variant="outline" size="sm" disabled={busyId === item.id} onClick={() => onAction(item, "keep_late")}>Keep as late</Button>
            </>
          ) : null}
          {type === "attendance_missing_checkout" ? (
            <Button size="sm" disabled={busyId === item.id} onClick={() => onAction(item, "review_missing_checkout")}>Mark reviewed</Button>
          ) : null}
          {type === "complaint" ? (
            <>
              <Button size="sm" disabled={busyId === item.id} onClick={() => onAction(item, "resolve")}>Resolve</Button>
              <Button variant="outline" size="sm" disabled={busyId === item.id} onClick={() => onAction(item, "review")}>Mark reviewing</Button>
            </>
          ) : null}
          <Button variant="ghost" size="sm" asChild>
            <Link href={item.sourceHref}>Open source</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export default function ManagerInboxPage() {
  const [data, setData] = useState<InboxData>({ needsDecision: [], needsReview: [], dailyExceptions: [] });
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    const response = await fetch("/api/manager/inbox", { cache: "no-store" });
    if (response.ok) setData(normalizeInboxData(await response.json()));
    setLoading(false);
  };
  useEffect(() => { void load(); }, []);

  const act = async (item: InboxItem, action: string) => {
    setBusyId(item.id);
    setError("");
    try {
      let url = item.sourceHref;
      let body: Record<string, unknown> = { action };
      if (item.sourceType === "membership") url = `/api/memberships/${item.id}`;
      if (item.sourceType === "leave_request") { url = `/api/leave-requests/${item.id}`; body = { action, reviewNote: action === "reject" ? "Rejected from Inbox." : undefined, rejectionNote: action === "reject" ? "Rejected from Inbox." : undefined }; }
      if (item.sourceType === "half_day_request") { url = `/api/leave-requests/${item.id}`; body = { action, requestKind: "half_day_request", reviewNote: action === "reject" ? "Rejected from Inbox." : undefined }; }
      if (item.sourceType?.startsWith("attendance_")) { url = "/api/attendance"; body = { attendanceId: item.id, action, note: action === "reject_remote" ? "Rejected from Inbox." : undefined }; }
      if (item.sourceType === "holiday_request" || item.sourceType === "holiday_change_request") { url = `/api/office-holidays/requests/${item.id}`; body = { action: action === "reject" ? "reject" : "approve" }; }
      if (item.sourceType === "complaint") { url = "/api/complaints"; body = { complaintId: item.id, status: action === "resolve" ? "resolved" : "reviewing", resolutionNote: action === "resolve" ? "Resolved from Inbox." : undefined }; }
      const response = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) { setError(result.error || "Failed to update item."); return; }
      await load();
    } catch {
      setError("Failed to update item.");
    } finally {
      setBusyId(null);
    }
  };

  const total = data.needsDecision.length + data.needsReview.length + data.dailyExceptions.length;

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Inbox"
        title="Things needing attention"
        description="Actions here update the source records directly."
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
      {!loading && total === 0 ? (
        <InlineAlert tone="success">
          <span className="inline-flex items-center gap-2"><CheckCircle2 className="h-4 w-4" />Inbox clear. No items need attention right now.</span>
        </InlineAlert>
      ) : null}

      {loading ? <ListSkeleton rows={5} /> : null}

      {!loading && (
        <Tabs defaultValue="needsDecision">
          <TabsList>
            <TabsTrigger value="needsDecision" className="gap-1.5">
              Decisions
              {data.needsDecision.length > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--color-warning)] px-1 text-[9px] font-bold text-[var(--color-warning-foreground)]">
                  {data.needsDecision.length}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="needsReview" className="gap-1.5">
              Reviews
              {data.needsReview.length > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--color-info)] px-1 text-[9px] font-bold text-[var(--color-info-foreground)]">
                  {data.needsReview.length}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="dailyExceptions" className="gap-1.5">
              Exceptions
              {data.dailyExceptions.length > 0 && (
                <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--color-danger)] px-1 text-[9px] font-bold text-[var(--color-danger-foreground)]">
                  {data.dailyExceptions.length}
                </span>
              )}
            </TabsTrigger>
          </TabsList>

          {SECTION_CONFIG.map(({ title, cardTone }, i) => {
            const tabValues = ["needsDecision", "needsReview", "dailyExceptions"];
            const items = [data.needsDecision, data.needsReview, data.dailyExceptions][i];
            return (
              <TabsContent key={tabValues[i]} value={tabValues[i]}>
                {items.length ? (
                  <div className="grid gap-3 md:grid-cols-2">
                    {items.map((item) => (
                      <ItemCard key={`${title}-${item.id}`} item={item} busyId={busyId} onAction={act} cardTone={cardTone} />
                    ))}
                  </div>
                ) : (
                  <EmptyState title="Nothing here" description="There are no open items in this section." />
                )}
              </TabsContent>
            );
          })}
        </Tabs>
      )}
    </PageContainer>
  );
}
