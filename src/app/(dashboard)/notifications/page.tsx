"use client";

import type { LucideIcon } from "lucide-react";
import {
  AlarmClock,
  ArrowRight,
  Bell,
  CalendarClock,
  CalendarDays,
  CalendarOff,
  Check,
  CheckCheck,
  ChevronDown,
  Megaphone,
  MessageSquareWarning,
  RefreshCw,
  UserPlus,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  EmptyState,
  InlineAlert,
  ListSkeleton,
  PageContainer,
  PageHeader,
  SectionCard,
} from "@/components/app/ui";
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

type Tone = "warning" | "info" | "primary" | "muted";

type Category = { key: string; label: string; icon: LucideIcon; tone: Tone };

// Source types map to a human category so the list reads as triage lanes,
// not one undifferentiated log. Matched by substring so new source_type
// values fall into the right lane (or the Updates fallback) without a change.
const CATEGORIES: Array<Category & { test: RegExp }> = [
  {
    test: /attendance/i,
    key: "attendance",
    label: "Attendance",
    icon: AlarmClock,
    tone: "warning",
  },
  { test: /holiday/i, key: "holiday", label: "Holidays", icon: CalendarDays, tone: "info" },
  { test: /leave/i, key: "leave", label: "Leave", icon: CalendarOff, tone: "info" },
  { test: /meeting/i, key: "meeting", label: "Meetings", icon: CalendarClock, tone: "info" },
  {
    test: /announce/i,
    key: "announcement",
    label: "Announcements",
    icon: Megaphone,
    tone: "primary",
  },
  {
    test: /complaint/i,
    key: "complaint",
    label: "Complaints",
    icon: MessageSquareWarning,
    tone: "warning",
  },
  { test: /member|join/i, key: "membership", label: "Membership", icon: UserPlus, tone: "info" },
];
const FALLBACK_CATEGORY: Category = { key: "general", label: "Updates", icon: Bell, tone: "muted" };

const CHIP_TONE: Record<Tone, string> = {
  warning:
    "bg-[var(--color-warning-surface)] text-[var(--color-warning-text)] border-[var(--color-warning-border)]",
  info: "bg-[var(--color-info-surface)] text-[var(--color-info-text)] border-[var(--color-info-border)]",
  primary:
    "bg-[var(--color-primary-muted)] text-[var(--color-primary-text)] border-[var(--color-primary-border)]",
  muted:
    "bg-[var(--color-muted)] text-[var(--color-muted-foreground)] border-[var(--color-border)]",
};

const VISIBLE_CAP = 5;

function categorize(sourceType: string): Category {
  return CATEGORIES.find((c) => c.test.test(sourceType ?? "")) ?? FALLBACK_CATEGORY;
}

type NotificationGroup = {
  cat: Category;
  items: NotificationItem[];
  unread: number;
  latest: number;
};

function emitNotificationCount(unreadCount: number) {
  window.dispatchEvent(
    new CustomEvent("office-ledger:notifications-updated", { detail: { unreadCount } }),
  );
}

function unreadSummary(count: number) {
  if (count === 0) return "All notifications are read.";
  return `${count} unread notification${count === 1 ? "" : "s"}.`;
}

// Relative label for scanning ("2h ago"); absolute string is exposed via
// title= so the exact timestamp stays one hover away.
function formatTime(value: string): { rel: string; abs: string } {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return { rel: "Date unavailable", abs: "" };
  const abs = date.toLocaleString();
  const diff = Date.now() - date.getTime();
  if (diff < 45_000) return { rel: "just now", abs };
  const mins = Math.round(diff / 60_000);
  if (mins < 60) return { rel: `${mins}m ago`, abs };
  const hours = Math.round(mins / 60);
  if (hours < 24) return { rel: `${hours}h ago`, abs };
  const days = Math.round(hours / 24);
  if (days < 7) return { rel: `${days}d ago`, abs };
  return { rel: date.toLocaleDateString(undefined, { month: "short", day: "numeric" }), abs };
}

export default function NotificationsPage() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [marking, setMarking] = useState(false);
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const abortRef = useRef<AbortController | null>(null);

  // Load only. Read state changes on explicit action (mark-all / per-item),
  // never on mount, so the unread model and the shell bell stay truthful.
  const load = async (announce = false) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/notifications", {
        cache: "no-store",
        signal: controller.signal,
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Failed to load notifications.");
        return;
      }
      const next: NotificationItem[] = data.notifications ?? [];
      const unread = Number(data.unreadCount ?? next.filter((n) => n.status === "unread").length);
      setItems(next);
      emitNotificationCount(unread);
      if (announce) setStatusMessage(`Notifications refreshed. ${unreadSummary(unread)}`);
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      setError("Failed to load notifications.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    return () => abortRef.current?.abort();
  }, []);

  useEffect(() => {
    const handler = () => void load();
    window.addEventListener("office-ledger:notifications-synced", handler);
    return () => window.removeEventListener("office-ledger:notifications-synced", handler);
  }, []);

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
      if (!response.ok) {
        setError(data.error || "Failed to mark notifications read.");
        return;
      }
      setItems(data.notifications ?? []);
      emitNotificationCount(Number(data.unreadCount ?? 0));
      setStatusMessage("All notifications marked as read.");
    } catch {
      setError("Failed to mark notifications read.");
    } finally {
      setMarking(false);
    }
  };

  // Optimistic single mark-read, used by the per-row button and by following
  // a notification's link. keepalive lets the PATCH finish through navigation;
  // a failure rolls the row back so the UI never lies about server state.
  const markOneRead = (item: NotificationItem) => {
    if (item.status !== "unread") return;
    setItems((prev) => {
      const next = prev.map((n) => (n.id === item.id ? { ...n, status: "read" as const } : n));
      emitNotificationCount(next.filter((n) => n.status === "unread").length);
      return next;
    });
    fetch(`/api/notifications/${item.id}`, { method: "PATCH", keepalive: true })
      .then((r) => {
        if (!r.ok) throw new Error("mark-read failed");
      })
      .catch(() => {
        setItems((prev) => {
          const next = prev.map((n) =>
            n.id === item.id ? { ...n, status: "unread" as const } : n,
          );
          emitNotificationCount(next.filter((n) => n.status === "unread").length);
          return next;
        });
        setError("Couldn't mark that notification read. Try again.");
      });
  };

  const unreadCount = items.filter((item) => item.status === "unread").length;

  const groups = useMemo<NotificationGroup[]>(() => {
    const visible = unreadOnly ? items.filter((i) => i.status === "unread") : items;
    const map = new Map<string, NotificationGroup>();
    for (const item of visible) {
      const cat = categorize(item.sourceType);
      let group = map.get(cat.key);
      if (!group) {
        group = { cat, items: [], unread: 0, latest: 0 };
        map.set(cat.key, group);
      }
      group.items.push(item);
      if (item.status === "unread") group.unread += 1;
      const t = new Date(item.createdAt).getTime();
      if (!Number.isNaN(t) && t > group.latest) group.latest = t;
    }
    return [...map.values()].sort(
      (a, b) => Number(b.unread > 0) - Number(a.unread > 0) || b.latest - a.latest,
    );
  }, [items, unreadOnly]);

  const toggle = (set: Set<string>, key: string, setter: (s: Set<string>) => void) => {
    const next = new Set(set);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setter(next);
  };

  return (
    <PageContainer>
      <p className="sr-only" role="status" aria-live="polite">
        {statusMessage}
      </p>

      <PageHeader
        title="Notifications"
        description="Updates from meetings, holidays, leave decisions, announcements, and membership changes."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => void load(true)} disabled={loading}>
              <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
              Refresh
            </Button>
            <Button
              size="sm"
              onClick={() => void markAllRead()}
              disabled={marking || unreadCount === 0}
            >
              <CheckCheck className="h-3.5 w-3.5" />
              {marking ? "Marking..." : "Mark all read"}
            </Button>
          </>
        }
      />

      {error ? (
        <InlineAlert tone="danger">
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void load(true)}
              className="tap-target font-semibold underline underline-offset-2 hover:no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-1"
            >
              Try again
            </button>
          </span>
        </InlineAlert>
      ) : null}

      <SectionCard
        title="Recent notifications"
        description="Grouped by source. Unread items are highlighted until you mark them as read."
        icon={Bell}
        className="overflow-hidden"
        action={
          // biome-ignore lint/a11y/useSemanticElements: a labelled group of toggle buttons, not a form field set
          <div
            className="inline-flex rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/40 p-0.5"
            role="group"
            aria-label="Filter notifications"
          >
            {(
              [
                ["all", "All", items.length],
                ["unread", "Unread", unreadCount],
              ] as const
            ).map(([value, label, count]) => {
              const active = (value === "unread") === unreadOnly;
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setUnreadOnly(value === "unread")}
                  className={cn(
                    "tap-target rounded-md px-2.5 py-1 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]",
                    active
                      ? "bg-[var(--color-card)] text-[var(--color-foreground)] shadow-sm"
                      : "text-[var(--color-muted-foreground)] hover:text-[var(--color-foreground)]",
                  )}
                >
                  {label}
                  <span
                    className={cn(
                      "ml-1.5 tabular-nums",
                      active ? "text-[var(--color-muted-foreground)]" : "opacity-70",
                    )}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        }
      >
        {loading ? <ListSkeleton rows={5} /> : null}

        {!loading && !error && items.length === 0 ? (
          <EmptyState
            title="No notifications yet"
            description="Meetings, holiday changes, and decisions will appear here."
            icon={Bell}
          />
        ) : null}

        {!loading && items.length > 0 && groups.length === 0 ? (
          <EmptyState
            title="You're all caught up"
            description="No unread notifications. Switch to All to see earlier updates."
            icon={Check}
          />
        ) : null}

        {!loading && groups.length > 0 ? (
          <div className="-mx-5 -mb-5 border-t border-[var(--color-border)]">
            {groups.map((group) => {
              const Icon = group.cat.icon;
              const isCollapsed = collapsed.has(group.cat.key);
              const showAll = expanded.has(group.cat.key);
              const visibleItems = showAll ? group.items : group.items.slice(0, VISIBLE_CAP);
              const hidden = group.items.length - visibleItems.length;
              return (
                <section
                  key={group.cat.key}
                  className="border-b border-[var(--color-border)] last:border-b-0"
                >
                  <h3>
                    <button
                      type="button"
                      onClick={() => toggle(collapsed, group.cat.key, setCollapsed)}
                      aria-expanded={!isCollapsed}
                      className="tap-target flex w-full items-center gap-2.5 bg-[var(--color-muted)]/30 px-5 py-2.5 text-left transition-colors duration-150 hover:bg-[var(--color-muted)]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-ring)]"
                    >
                      <ChevronDown
                        className={cn(
                          "h-4 w-4 shrink-0 text-[var(--color-muted-foreground)] transition-transform duration-150",
                          isCollapsed && "-rotate-90",
                        )}
                        aria-hidden
                      />
                      <span
                        className={cn(
                          "flex h-6 w-6 shrink-0 items-center justify-center rounded-md border",
                          CHIP_TONE[group.cat.tone],
                        )}
                      >
                        <Icon className="h-3.5 w-3.5" aria-hidden />
                      </span>
                      <span className="text-sm font-semibold text-[var(--color-foreground)]">
                        {group.cat.label}
                      </span>
                      <span className="text-xs tabular-nums text-[var(--color-muted-foreground)]">
                        {group.items.length}
                      </span>
                      {group.unread > 0 ? (
                        <span className="ml-auto rounded-full bg-[var(--color-info-surface)] px-2 py-0.5 text-xs font-semibold tabular-nums text-[var(--color-info-text)]">
                          {group.unread} unread
                        </span>
                      ) : null}
                    </button>
                  </h3>

                  {!isCollapsed ? (
                    <ul className="divide-y divide-[var(--color-border)]">
                      {visibleItems.map((item) => {
                        const isUnread = item.status === "unread";
                        const time = formatTime(item.createdAt);
                        return (
                          <li
                            key={item.id}
                            className={cn(
                              "flex gap-3 px-5 py-3.5 transition-colors duration-150",
                              isUnread
                                ? "bg-[var(--color-info-surface)]/60"
                                : "bg-[var(--color-card)]",
                            )}
                          >
                            {isUnread ? (
                              <span
                                className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--color-info)]"
                                aria-hidden
                              />
                            ) : (
                              <span className="mt-1.5 h-1.5 w-1.5 shrink-0" aria-hidden />
                            )}
                            <div className="min-w-0 flex-1">
                              <p
                                className={cn(
                                  "text-sm text-[var(--color-foreground)]",
                                  isUnread ? "font-semibold" : "font-medium",
                                )}
                              >
                                {item.title}
                              </p>
                              <p className="mt-0.5 text-sm text-[var(--color-muted-foreground)]">
                                {item.message}
                              </p>
                              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--color-muted-foreground)]">
                                <time dateTime={item.createdAt} title={time.abs}>
                                  {time.rel}
                                </time>
                                {isUnread ? (
                                  <>
                                    <span aria-hidden>·</span>
                                    <span className="font-semibold text-[var(--color-info-text)]">
                                      Unread
                                    </span>
                                  </>
                                ) : null}
                                {item.href ? (
                                  <>
                                    <span aria-hidden>·</span>
                                    <Link
                                      href={item.href}
                                      onClick={() => markOneRead(item)}
                                      className="tap-target inline-flex items-center gap-1 font-semibold text-[var(--color-primary-text)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] focus-visible:ring-offset-1"
                                    >
                                      View details
                                      <ArrowRight className="h-3 w-3" aria-hidden />
                                    </Link>
                                  </>
                                ) : null}
                              </div>
                            </div>
                            {isUnread ? (
                              <Button
                                variant="ghost"
                                size="icon"
                                className="shrink-0 text-[var(--color-muted-foreground)] hover:text-[var(--color-foreground)]"
                                onClick={() => markOneRead(item)}
                                aria-label={`Mark "${item.title}" as read`}
                                title="Mark as read"
                              >
                                <Check className="h-4 w-4" />
                              </Button>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}

                  {!isCollapsed && hidden > 0 ? (
                    <button
                      type="button"
                      onClick={() => toggle(expanded, group.cat.key, setExpanded)}
                      className="tap-target w-full border-t border-[var(--color-border)] bg-[var(--color-card)] px-5 py-2.5 text-xs font-semibold text-[var(--color-primary-text)] transition-colors duration-150 hover:bg-[var(--color-muted)]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-ring)]"
                    >
                      Show {hidden} more in {group.cat.label}
                    </button>
                  ) : null}

                  {!isCollapsed && showAll && group.items.length > VISIBLE_CAP ? (
                    <button
                      type="button"
                      onClick={() => toggle(expanded, group.cat.key, setExpanded)}
                      className="tap-target w-full border-t border-[var(--color-border)] bg-[var(--color-card)] px-5 py-2.5 text-xs font-semibold text-[var(--color-muted-foreground)] transition-colors duration-150 hover:bg-[var(--color-muted)]/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-ring)]"
                    >
                      Show less
                    </button>
                  ) : null}
                </section>
              );
            })}
          </div>
        ) : null}
      </SectionCard>
    </PageContainer>
  );
}
