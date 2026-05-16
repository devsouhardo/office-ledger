"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAppSession as useSession } from "@/lib/use-app-session";
import { Archive, Edit3 } from "lucide-react";
import { EmptyState, PageHeader, RoleLoadingState, SectionCard, StatusBadge } from "@/components/app/ui";
import { markNoticesSeen } from "@/lib/notice-read-state";
import { useWorkspaceStore, type NoticeRecord } from "@/lib/workspace-store";

const NOTICE_TYPES = [
  { value: "general", label: "General", color: "bg-slate-100 text-slate-800" },
  { value: "event", label: "Event", color: "bg-blue-100 text-blue-800" },
  { value: "holiday", label: "Holiday", color: "bg-emerald-100 text-emerald-800" },
  { value: "urgent", label: "Urgent", color: "bg-rose-100 text-rose-800" },
] as const;

export default function NoticesPage() {
  const { data: session, status: sessionStatus } = useSession();
  const { setSnapshot } = useWorkspaceStore();

  const [archiveView, setArchiveView] = useState<"active" | "archived">("active");
  const [announcements, setAnnouncements] = useState<NoticeRecord[]>([]);
  const [announcementsLoading, setAnnouncementsLoading] = useState(false);

  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [archivingNoticeId, setArchivingNoticeId] = useState<string | null>(null);
  const [editingNoticeId, setEditingNoticeId] = useState<string | null>(null);
  const [errorText, setErrorText] = useState("");
  const [form, setForm] = useState({ title: "", content: "", type: "general" });

  const role = session?.user?.effectiveRole ?? session?.user?.role;
  const isManager = role === "manager" || role === "superadmin";
  const currentUserId = session?.user?.id;

  const urgent = useMemo(
    () =>
      archiveView === "active"
        ? announcements.filter((notice) => notice.type === "urgent")
        : [],
    [archiveView, announcements],
  );

  const regular = useMemo(
    () =>
      archiveView === "active"
        ? announcements.filter((notice) => notice.type !== "urgent")
        : announcements,
    [archiveView, announcements],
  );

  const loadAnnouncements = useCallback(async () => {
    setAnnouncementsLoading(true);
    setErrorText("");

    try {
      const response = await fetch(`/api/notices?status=${archiveView}`, {
        cache: "no-store",
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        setErrorText(data?.error || "Failed to load announcements.");
        setAnnouncements([]);
        return;
      }

      const loadedAnnouncements = Array.isArray(data?.notices)
        ? (data.notices as NoticeRecord[])
        : [];

      setAnnouncements(loadedAnnouncements);

      /*
        Important:
        Only active announcements should update the shared workspace snapshot.

        Archived announcements are page-specific history records. If we store
        archived items into the shared snapshot, the AppShell/workspace refresh
        can overwrite this page and make the archived tab suddenly show active
        announcements again.
      */
      if (archiveView === "active") {
        setSnapshot((current) => ({
          ...current,
          notices: loadedAnnouncements,
        }));
      }
    } catch {
      setErrorText("Failed to load announcements.");
      setAnnouncements([]);
    } finally {
      setAnnouncementsLoading(false);
    }
  }, [archiveView, setSnapshot]);

  useEffect(() => {
    void loadAnnouncements();
  }, [loadAnnouncements]);

  useEffect(() => {
    setShowForm(false);
    setEditingNoticeId(null);
    setErrorText("");
  }, [archiveView]);

  useEffect(() => {
    if (!currentUserId || announcements.length === 0 || archiveView === "archived") {
      return;
    }

    markNoticesSeen(
      announcements.map((notice) => notice.id),
      currentUserId,
    );
  }, [archiveView, currentUserId, announcements]);

  const resetComposer = () => {
    setForm({ title: "", content: "", type: "general" });
    setEditingNoticeId(null);
    setShowForm(false);
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!isManager || archiveView === "archived") {
      return;
    }

    setSaving(true);
    setErrorText("");

    void (async () => {
      try {
        const response = await fetch(
          editingNoticeId ? `/api/notices/${editingNoticeId}` : "/api/notices",
          {
            method: editingNoticeId ? "PATCH" : "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(form),
          },
        );

        const data = await response.json().catch(() => null);

        if (!response.ok) {
          setErrorText(
            data?.error ||
              `Failed to ${editingNoticeId ? "update" : "publish"} announcement.`,
          );
          return;
        }

        const savedNotice = data.notice as NoticeRecord;

        setAnnouncements((current) =>
          editingNoticeId
            ? current.map((notice) =>
                notice.id === editingNoticeId ? savedNotice : notice,
              )
            : [savedNotice, ...current],
        );

        setSnapshot((current) => ({
          ...current,
          notices: editingNoticeId
            ? current.notices.map((notice) =>
                notice.id === editingNoticeId ? savedNotice : notice,
              )
            : [savedNotice, ...current.notices],
        }));

        resetComposer();
      } catch {
        setErrorText(
          `Failed to ${editingNoticeId ? "update" : "publish"} announcement.`,
        );
      } finally {
        setSaving(false);
      }
    })();
  };

  const startEditingNotice = (notice: NoticeRecord) => {
    if (archiveView === "archived") {
      return;
    }

    setEditingNoticeId(notice.id);
    setForm({
      title: notice.title,
      content: notice.content,
      type: notice.type,
    });
    setErrorText("");
    setShowForm(true);
  };

  const handleArchiveNotice = async (noticeId: string) => {
    if (!isManager || archiveView === "archived") {
      return;
    }

    setArchivingNoticeId(noticeId);
    setErrorText("");

    try {
      const response = await fetch(`/api/notices/${noticeId}`, {
        method: "DELETE",
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        setErrorText(data?.error || "Failed to archive announcement.");
        return;
      }

      setAnnouncements((current) =>
        current.filter((notice) => notice.id !== noticeId),
      );

      setSnapshot((current) => ({
        ...current,
        notices: current.notices.filter((notice) => notice.id !== noticeId),
      }));

      if (editingNoticeId === noticeId) {
        resetComposer();
      }
    } catch {
      setErrorText("Failed to archive announcement.");
    } finally {
      setArchivingNoticeId(null);
    }
  };

  const renderNotice = (notice: NoticeRecord, urgentStyle = false) => {
    const typeInfo =
      NOTICE_TYPES.find((entry) => entry.value === notice.type) ?? NOTICE_TYPES[0];

    const archived = archiveView === "archived" || Boolean(notice.archivedAt);

    return (
      <div
        key={notice.id}
        className={
          urgentStyle
            ? "relative rounded-2xl border-2 border-rose-300 bg-rose-50/50 p-6 shadow-sm"
            : "rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
        }
      >
        {urgentStyle ? (
          <div className="absolute bottom-0 left-0 top-0 w-2 rounded-l-2xl bg-rose-500" />
        ) : null}

        <div className={urgentStyle ? "pl-3" : ""}>
          <div className="mb-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <h3
              className={
                urgentStyle
                  ? "text-xl font-bold text-slate-900"
                  : "text-lg font-bold text-slate-900"
              }
            >
              {notice.title}
            </h3>

            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex w-fit items-center rounded-md px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${typeInfo.color}`}
              >
                {typeInfo.label}
              </span>

              {archived ? <StatusBadge label="Archived" tone="slate" /> : null}
            </div>
          </div>

          <p
            className={
              urgentStyle
                ? "whitespace-pre-wrap text-slate-700"
                : "mb-4 whitespace-pre-wrap text-sm text-slate-600"
            }
          >
            {notice.content}
          </p>

          <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 text-xs font-semibold text-slate-400">
            <span>{notice.authorName}</span>
            <span>•</span>
            <span>
              {new Date(notice.createdAt).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>

            {notice.archivedAt ? (
              <>
                <span>•</span>
                <span>
                  Archived{" "}
                  {new Date(notice.archivedAt).toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                  })}
                </span>
              </>
            ) : null}

            {isManager && !archived ? (
              <>
                <span>•</span>

                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-slate-500 transition hover:text-slate-800"
                  onClick={() => startEditingNotice(notice)}
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Edit
                </button>

                <button
                  type="button"
                  className="inline-flex items-center gap-1 text-rose-600 transition hover:text-rose-800 disabled:cursor-not-allowed disabled:opacity-60"
                  onClick={() => void handleArchiveNotice(notice.id)}
                  disabled={archivingNoticeId === notice.id}
                >
                  <Archive className="h-3.5 w-3.5" />
                  {archivingNoticeId === notice.id ? "Archiving..." : "Archive"}
                </button>
              </>
            ) : null}
          </div>
        </div>
      </div>
    );
  };

  if (sessionStatus === "loading" || !role) {
    return <RoleLoadingState title="Loading announcements" description="Checking your workspace role before showing announcement tools." />;
  }

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <PageHeader
        eyebrow="Announcements"
        title="Workspace announcements"
        description={
          isManager
            ? "Managers publish active announcements and can review archived announcement history here."
            : "Employees can read active workspace announcements posted by management."
        }
        actions={
          isManager && archiveView === "active" ? (
            <button
              className="cta-primary"
              onClick={() => {
                if (showForm) {
                  resetComposer();
                  return;
                }

                setErrorText("");
                setShowForm(true);
              }}
            >
              {showForm ? "Cancel" : "Post announcement"}
            </button>
          ) : null
        }
      />

      {isManager ? (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={archiveView === "active" ? "cta-primary" : "cta-secondary"}
            onClick={() => setArchiveView("active")}
          >
            Active announcements
          </button>

          <button
            type="button"
            className={
              archiveView === "archived" ? "cta-primary" : "cta-secondary"
            }
            onClick={() => setArchiveView("archived")}
          >
            Archived announcements
          </button>
        </div>
      ) : null}

      {showForm && isManager && archiveView === "active" ? (
        <SectionCard
          title={editingNoticeId ? "Edit announcement" : "Create announcement"}
          description="Active announcements appear on the board immediately. Archive them instead of deleting them."
        >
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid gap-5 md:grid-cols-3">
              <div className="input-shell md:col-span-2">
                <label className="input-label">Announcement title</label>
                <input
                  className="input-control"
                  value={form.title}
                  onChange={(event) =>
                    setForm({ ...form, title: event.target.value })
                  }
                  placeholder="Office closed for Eid"
                />
              </div>

              <div className="input-shell">
                <label className="input-label">Category</label>
                <select
                  className="input-control"
                  value={form.type}
                  onChange={(event) =>
                    setForm({ ...form, type: event.target.value })
                  }
                >
                  {NOTICE_TYPES.map((entry) => (
                    <option key={entry.value} value={entry.value}>
                      {entry.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="input-shell md:col-span-3">
                <label className="input-label">Message content</label>
                <textarea
                  className="input-control min-h-28 resize-y"
                  value={form.content}
                  onChange={(event) =>
                    setForm({ ...form, content: event.target.value })
                  }
                  placeholder="Write your announcement details here..."
                />
              </div>
            </div>

            <div className="flex justify-end gap-3">
              {editingNoticeId ? (
                <button
                  type="button"
                  className="cta-secondary"
                  onClick={resetComposer}
                >
                  Cancel edit
                </button>
              ) : null}

              <button type="submit" disabled={saving} className="cta-primary">
                {saving
                  ? editingNoticeId
                    ? "Saving..."
                    : "Posting..."
                  : editingNoticeId
                    ? "Save announcement"
                    : "Publish announcement"}
              </button>
            </div>

            {errorText ? (
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-700">
                {errorText}
              </div>
            ) : null}
          </form>
        </SectionCard>
      ) : null}

      {!showForm && errorText ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-700">
          {errorText}
        </div>
      ) : null}

      {announcementsLoading ? (
        <EmptyState
          title="Loading announcements"
          description="Please wait while the announcement records load."
        />
      ) : announcements.length === 0 ? (
        <EmptyState
          title={
            archiveView === "archived"
              ? "No archived announcements"
              : "No announcements"
          }
          description={
            archiveView === "archived"
              ? "Archived announcements will stay here for manager history."
              : "Post the first announcement to activate the board."
          }
        />
      ) : (
        <div className="space-y-8">
          {archiveView === "active" && urgent.length > 0 ? (
            <SectionCard
              title="Urgent"
              description="Priority announcements shown at the top"
            >
              <div className="space-y-4">
                {urgent.map((notice) => renderNotice(notice, true))}
              </div>
            </SectionCard>
          ) : null}

          <SectionCard
            title={
              archiveView === "archived"
                ? "Archived announcements"
                : "Recent announcements"
            }
            description={
              archiveView === "archived"
                ? `${announcements.length} preserved announcement records`
                : `${regular.length} standard announcements`
            }
          >
            <div className="space-y-4">
              {regular.map((notice) => renderNotice(notice))}
            </div>
          </SectionCard>
        </div>
      )}
    </div>
  );
}