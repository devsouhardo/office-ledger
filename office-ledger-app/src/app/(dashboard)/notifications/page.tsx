"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BellRing, Bell, CheckCheck, RefreshCw } from "lucide-react";
import { EmptyState, ListSkeleton, PageHeader, SectionCard, StatusBadge, InlineAlert, PageContainer } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type NotificationItem = {
  id: string;
  title: string;
  message: string;
  href?: string | null;
  status: "unread" | "read";
  sourceType: string;
  sourceId?: string | null;
  createdAt: string;
};

function emitNotificationCount(unreadCount: number) {
  window.dispatchEvent(new CustomEvent("office-ledger:notifications-updated", { detail: { unreadCount } }));
}

async function markAllNotificationsRead() {
  const response = await fetch("/api/notifications", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ markAllRead: true }),
  });
  return response;
}

function formatCreatedAt(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : date.toLocaleString();
}

export default function NotificationsPage() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [marking, setMarking] = useState(false);
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    const response = await fetch("/api/notifications", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) setError(data.error || "Failed to load notifications.");
    else {
      if (Number(data.unreadCount ?? 0) > 0) {
        const markReadResponse = await markAllNotificationsRead();
        const markReadData = await markReadResponse.json().catch(() => null);
        if (markReadResponse.ok) {
          setItems(markReadData?.notifications ?? data.notifications ?? []);
          emitNotificationCount(Number(markReadData?.unreadCount ?? 0));
        } else {
          setItems(data.notifications ?? []);
          emitNotificationCount(Number(data.unreadCount ?? 0));
        }
      } else {
        setItems(data.notifications ?? []);
        emitNotificationCount(0);
      }
    }
    setLoading(false);
  };

  useEffect(() => { void load(); }, []);

  const markAllRead = async () => {
    setMarking(true);
    setError("");
    try {
      const response = await fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAllRead: true }),
      });
      const data = await response.json();
      if (!response.ok) { setError(data.error || "Failed to mark notifications read."); return; }
      setItems(data.notifications ?? []);
      emitNotificationCount(Number(data.unreadCount ?? 0));
    } catch {
      setError("Failed to mark notifications read.");
    } finally {
      setMarking(false);
    }
  };

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Notifications"
        title="Updates"
        description="Source-based updates from meetings, holidays, leave decisions, announcements, and membership actions."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void load()}>
              <RefreshCw className="h-3.5 w-3.5" />
              Refresh
            </Button>
            <Button size="sm" onClick={() => void markAllRead()} disabled={marking || items.every((item) => item.status === "read")}>
              <CheckCheck className="h-3.5 w-3.5" />
              {marking ? "Marking..." : "Mark all read"}
            </Button>
          </>
        }
      />

      {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}

      <SectionCard title="Recent notifications" description="Unread items are highlighted until you mark them as read." icon={Bell}>
        {loading ? <ListSkeleton rows={5} /> : null}
        {!loading && items.length === 0 ? (
          <EmptyState title="No notifications yet" description="Meetings, holiday changes, and decisions will appear here." />
        ) : null}
        {!loading && items.length > 0 ? (
          <div className="space-y-2.5">
            {items.map((item) => (
              <div
                key={item.id}
                className={cn(
                  "rounded-lg border p-4 transition-all duration-150",
                  item.status === "unread"
                    ? "border-[var(--color-info-border)] bg-[var(--color-info-surface)]"
                    : "border-[var(--color-border)] bg-[var(--color-card)]",
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-sm font-semibold text-[var(--color-foreground)]">{item.title}</p>
                    <p className="text-sm text-[var(--color-muted-foreground)]">{item.message}</p>
                    <p className="text-xs text-[var(--color-muted-foreground)]">
                      {formatCreatedAt(item.createdAt)}
                    </p>
                  </div>
                  <StatusBadge
                    label={item.status === "unread" ? "Unread" : "Read"}
                    tone={item.status === "unread" ? "info" : "muted"}
                  />
                </div>
                {item.href ? (
                  <Link
                    href={item.href}
                    className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-primary)] hover:underline"
                  >
                    <BellRing className="h-3.5 w-3.5" />
                    {item.href === "/inbox" ? "Review in inbox" : "Open source"}
                  </Link>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}
      </SectionCard>
    </PageContainer>
  );
}
