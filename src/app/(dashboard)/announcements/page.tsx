"use client";

import { Archive, Megaphone, Plus } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ConfirmDialog,
  EmptyState,
  ListSkeleton,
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
import { getUnseenNoticeIds } from "@/lib/notice-read-state";
import { useAppSession as useSession } from "@/lib/use-app-session";
import { cn } from "@/lib/utils";
import {
  type NoticeRecord,
  updateWorkspaceSnapshot,
  useWorkspaceSlice,
} from "@/lib/workspace-store";

type ApiNotice = {
  id: string;
  title: string;
  content: string;
  audience?: string;
  department?: string | null;
  isPinned?: boolean;
  archivedAt?: string | null;
  createdAt?: string;
  authorName?: string;
};

function toNoticeRecord(row: ApiNotice): NoticeRecord {
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    type: "general",
    authorName: row.authorName ?? "Manager",
    createdAt: row.createdAt ?? new Date().toISOString(),
    archivedAt: row.archivedAt ?? null,
  };
}

function formatWhen(value?: string) {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const selectClass =
  "flex h-9 w-full rounded-md border border-[var(--color-input)] bg-[var(--color-card)] px-3 py-1 text-base shadow-sm sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]";

export default function AnnouncementsPage() {
  const { data: session, status: sessionStatus } = useSession();
  const snapshot = { notices: useWorkspaceSlice("notices") };
  const setSnapshot = updateWorkspaceSnapshot;
  const [initialLoading, setInitialLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<NoticeRecord | null>(null);
  const [archiveError, setArchiveError] = useState("");
  const [form, setForm] = useState({
    title: "",
    content: "",
    audience: "all",
    department: "",
    isPinned: false,
  });

  const role = session?.user?.effectiveRole ?? session?.user?.role;
  const isManager = role === "manager" || role === "superadmin";
  const currentUserId = session?.user?.appUserId ?? session?.user?.id;

  const loadNotices = useCallback(async () => {
    try {
      const response = await fetch("/api/notices", { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json();
      const rows = (data.notices ?? data.announcements ?? []) as ApiNotice[];
      setSnapshot((current) => ({ ...current, notices: rows.map(toNoticeRecord) }));
    } finally {
      setInitialLoading(false);
    }
  }, [setSnapshot]);

  useEffect(() => {
    void loadNotices();
  }, [loadNotices]);

  const activeNotices = useMemo(
    () => snapshot.notices.filter((n) => !n.archivedAt),
    [snapshot.notices],
  );
  const archivedNotices = useMemo(
    () => snapshot.notices.filter((n) => n.archivedAt),
    [snapshot.notices],
  );
  const unseenIds = useMemo(
    () => (currentUserId ? getUnseenNoticeIds(activeNotices, currentUserId) : []),
    [activeNotices, currentUserId],
  );

  const handleCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    const title = form.title.trim();
    const content = form.content.trim();
    if (!title || !content) {
      setError("Title and content are required.");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/notices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          content,
          audience: form.audience,
          department: form.audience === "department" ? form.department : undefined,
          isPinned: form.isPinned,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Failed to publish announcement.");
        return;
      }
      const created = toNoticeRecord((data.notice ?? data.announcement) as ApiNotice);
      setSnapshot((current) => ({ ...current, notices: [created, ...current.notices] }));
      setForm({ title: "", content: "", audience: "all", department: "", isPinned: false });
      setShowForm(false);
    } catch {
      setError("Failed to publish announcement.");
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async () => {
    if (!archiveTarget) return;
    setSaving(true);
    setArchiveError("");
    try {
      const response = await fetch(`/api/notices/${archiveTarget.id}`, { method: "DELETE" });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setArchiveError(data?.error || "Failed to archive.");
        return;
      }
      const archived = toNoticeRecord((data.notice ?? data.announcement) as ApiNotice);
      setSnapshot((current) => ({
        ...current,
        notices: current.notices.map((n) => (n.id === archived.id ? archived : n)),
      }));
      setArchiveTarget(null);
    } catch {
      setArchiveError("Failed to archive announcement.");
    } finally {
      setSaving(false);
    }
  };

  if (sessionStatus === "loading" || !role) {
    return (
      <RoleLoadingState title="Loading announcements" description="Checking your workspace role." />
    );
  }

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Workspace"
        title="Announcements"
        description="Company-wide updates, events, and urgent notices for your workspace."
        actions={
          isManager ? (
            <Button size="sm" onClick={() => setShowForm((open) => !open)}>
              <Plus className="h-3.5 w-3.5" />
              {showForm ? "Close" : "Publish"}
            </Button>
          ) : undefined
        }
      />

      {archiveError && <p className="text-sm text-[var(--color-danger-text)]">{archiveError}</p>}

      {showForm && isManager && (
        <SectionCard
          title="Publish announcement"
          description="Everyone in the workspace will see this."
        >
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="ann-title">Title</Label>
              <Input
                id="ann-title"
                value={form.title}
                onChange={(e) => setForm((c) => ({ ...c, title: e.target.value }))}
                required
                maxLength={200}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ann-content">Content</Label>
              <Textarea
                id="ann-content"
                value={form.content}
                onChange={(e) => setForm((c) => ({ ...c, content: e.target.value }))}
                className="min-h-[7rem]"
                required
                maxLength={5000}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="ann-audience">Audience</Label>
                <select
                  id="ann-audience"
                  className={selectClass}
                  value={form.audience}
                  onChange={(e) => setForm((c) => ({ ...c, audience: e.target.value }))}
                >
                  <option value="all">Everyone</option>
                  <option value="department">Department</option>
                </select>
              </div>
              {form.audience === "department" && (
                <div className="space-y-1.5">
                  <Label htmlFor="ann-dept">Department</Label>
                  <Input
                    id="ann-dept"
                    value={form.department}
                    onChange={(e) => setForm((c) => ({ ...c, department: e.target.value }))}
                  />
                </div>
              )}
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-[var(--color-foreground)]">
              <input
                type="checkbox"
                checked={form.isPinned}
                className="accent-[var(--color-primary)]"
                onChange={(e) => setForm((c) => ({ ...c, isPinned: e.target.checked }))}
              />
              Pin to top
            </label>
            {error && <p className="text-sm text-[var(--color-danger-text)]">{error}</p>}
            <div className="flex justify-end">
              <Button type="submit" disabled={saving}>
                {saving ? "Publishing..." : "Publish"}
              </Button>
            </div>
          </form>
        </SectionCard>
      )}

      <SectionCard
        title={`Active (${activeNotices.length})`}
        description={
          unseenIds.length > 0
            ? `${unseenIds.length} unread for you`
            : "You're caught up on active announcements."
        }
      >
        {initialLoading ? (
          <ListSkeleton rows={4} />
        ) : activeNotices.length === 0 ? (
          <EmptyState
            title="No announcements yet"
            description={
              isManager
                ? "Publish the first update for your team."
                : "Managers will post updates here."
            }
            action={
              isManager ? (
                <Button variant="outline" size="sm" onClick={() => setShowForm(true)}>
                  Publish announcement
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ul className="space-y-2.5">
            {activeNotices.map((notice) => {
              const unread = unseenIds.includes(notice.id);
              return (
                <li
                  key={notice.id}
                  className={cn(
                    "rounded-lg border p-4 transition-colors",
                    unread
                      ? "border-[var(--color-info-border)] bg-[var(--color-info-muted)]"
                      : "border-[var(--color-border)] bg-[var(--color-muted)]/20",
                  )}
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <Megaphone className="h-4 w-4 text-[var(--color-primary-text)]" />
                        <h3 className="text-sm font-semibold text-[var(--color-foreground)]">
                          {notice.title}
                        </h3>
                        {unread ? <StatusBadge label="Unread" tone="info" /> : null}
                      </div>
                      <p className="text-sm text-[var(--color-muted-foreground)]">
                        {notice.content}
                      </p>
                      <p className="text-xs text-[var(--color-muted-foreground)]">
                        {notice.authorName} · {formatWhen(notice.createdAt)}
                      </p>
                    </div>
                    {isManager && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="shrink-0 self-start text-[var(--color-muted-foreground)]"
                        onClick={() => setArchiveTarget(notice)}
                      >
                        <Archive className="h-3.5 w-3.5" />
                        Archive
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </SectionCard>

      {isManager && archivedNotices.length > 0 && (
        <SectionCard
          title={`Archived (${archivedNotices.length})`}
          description="Past announcements kept for reference."
        >
          <ul className="space-y-1.5">
            {archivedNotices.map((notice) => (
              <li
                key={notice.id}
                className="flex items-center justify-between gap-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] px-4 py-2.5 text-sm transition-colors hover:bg-[var(--color-primary-muted)]/40"
              >
                <span className="font-medium text-[var(--color-foreground)]">{notice.title}</span>
                <span className="text-xs text-[var(--color-muted-foreground)]">
                  {formatWhen(notice.archivedAt ?? notice.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </SectionCard>
      )}

      <ConfirmDialog
        open={Boolean(archiveTarget)}
        title="Archive announcement?"
        description={`"${archiveTarget?.title ?? ""}" will move to archived history.`}
        confirmLabel="Archive"
        danger
        onCancel={() => {
          setArchiveTarget(null);
          setArchiveError("");
        }}
        onConfirm={() => void handleArchive()}
      />
    </PageContainer>
  );
}
