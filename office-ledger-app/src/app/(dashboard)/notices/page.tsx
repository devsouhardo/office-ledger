"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { EmptyState, PageHeader, SectionCard } from "@/components/app/ui";
import { markNoticesSeen } from "@/lib/notice-read-state";
import { useWorkspaceStore, type NoticeRecord } from "@/lib/workspace-store";

const NOTICE_TYPES = [
  { value: "general", label: "General", icon: "📢", color: "bg-slate-100 text-slate-800" },
  { value: "event", label: "Event", icon: "🎉", color: "bg-blue-100 text-blue-800" },
  { value: "holiday", label: "Holiday", icon: "🌴", color: "bg-emerald-100 text-emerald-800" },
  { value: "urgent", label: "Urgent", icon: "🚨", color: "bg-rose-100 text-rose-800" },
] as const;

export default function NoticesPage() {
  const { data: session } = useSession();
  const { snapshot, setSnapshot } = useWorkspaceStore();
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingNoticeId, setDeletingNoticeId] = useState<string | null>(null);
  const [editingNoticeId, setEditingNoticeId] = useState<string | null>(null);
  const [errorText, setErrorText] = useState("");
  const [form, setForm] = useState({ title: "", content: "", type: "general" });
  const isManager = session?.user?.role === "manager" || session?.user?.role === "superadmin";
  const currentUserId = session?.user?.id;

  const notices = snapshot.notices;
  const urgent = notices.filter((notice) => notice.type === "urgent");
  const regular = notices.filter((notice) => notice.type !== "urgent");

  useEffect(() => {
    let cancelled = false;

    const loadNotices = async () => {
      try {
        const response = await fetch("/api/notices", { cache: "no-store" });
        if (!response.ok) {
          return;
        }

        const data = await response.json();
        if (cancelled || !Array.isArray(data.notices)) {
          return;
        }

        setSnapshot((current) => ({
          ...current,
          notices: data.notices as NoticeRecord[],
        }));
      } catch {
        return;
      }
    };

    void loadNotices();

    return () => {
      cancelled = true;
    };
  }, [setSnapshot]);

  useEffect(() => {
    if (!currentUserId || notices.length === 0) {
      return;
    }

    markNoticesSeen(notices.map((notice) => notice.id), currentUserId);
  }, [currentUserId, notices]);

  const resetComposer = () => {
    setForm({ title: "", content: "", type: "general" });
    setEditingNoticeId(null);
    setShowForm(false);
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!isManager) {
      return;
    }

    setSaving(true);
    setErrorText("");

    void (async () => {
      try {
        const response = await fetch(editingNoticeId ? `/api/notices/${editingNoticeId}` : "/api/notices", {
          method: editingNoticeId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(form),
        });

        const data = await response.json();
        if (!response.ok) {
          setErrorText(data.error || `Failed to ${editingNoticeId ? "update" : "publish"} notice.`);
          return;
        }

        setSnapshot((current) => ({
          ...current,
          notices: editingNoticeId
            ? current.notices.map((notice) =>
                notice.id === editingNoticeId ? (data.notice as NoticeRecord) : notice,
              )
            : [data.notice as NoticeRecord, ...current.notices],
        }));

        resetComposer();
      } catch {
        setErrorText(`Failed to ${editingNoticeId ? "update" : "publish"} notice.`);
      } finally {
        setSaving(false);
      }
    })();
  };

  const startEditingNotice = (notice: NoticeRecord) => {
    setEditingNoticeId(notice.id);
    setForm({
      title: notice.title,
      content: notice.content,
      type: notice.type,
    });
    setErrorText("");
    setShowForm(true);
  };

  const handleDeleteNotice = async (noticeId: string) => {
    if (!isManager) {
      return;
    }

    setDeletingNoticeId(noticeId);
    setErrorText("");

    try {
      const response = await fetch(`/api/notices/${noticeId}`, { method: "DELETE" });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setErrorText(data?.error || "Failed to delete notice.");
        return;
      }

      setSnapshot((current) => ({
        ...current,
        notices: current.notices.filter((notice) => notice.id !== noticeId),
      }));

      if (editingNoticeId === noticeId) {
        resetComposer();
      }
    } catch {
      setErrorText("Failed to delete notice.");
    } finally {
      setDeletingNoticeId(null);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <PageHeader
        eyebrow="Notice board"
        title="Workspace announcements"
        description={
          isManager
            ? "Managers publish official workspace announcements here."
            : "Employees can read workspace announcements posted by management."
        }
        actions={
          isManager ? (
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
              {showForm ? "Cancel" : "Post notice"}
            </button>
          ) : null
        }
      />

      {showForm && isManager ? (
        <SectionCard
          title={editingNoticeId ? "Edit announcement" : "Create announcement"}
          description="Notices appear on the board immediately."
        >
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid gap-5 md:grid-cols-3">
              <div className="input-shell md:col-span-2">
                <label className="input-label">Notice title</label>
                <input className="input-control" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Office closed for Eid" />
              </div>
              <div className="input-shell">
                <label className="input-label">Category</label>
                <select className="input-control" value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}>
                  {NOTICE_TYPES.map((entry) => (
                    <option key={entry.value} value={entry.value}>
                      {entry.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="input-shell md:col-span-3">
                <label className="input-label">Message content</label>
                <textarea className="input-control min-h-28 resize-y" value={form.content} onChange={(event) => setForm({ ...form, content: event.target.value })} placeholder="Write your announcement details here..." />
              </div>
            </div>
            <div className="flex justify-end gap-3">
              {editingNoticeId ? (
                <button type="button" className="cta-secondary" onClick={resetComposer}>
                  Cancel edit
                </button>
              ) : null}
              <button type="submit" disabled={saving} className="cta-primary">
                {saving ? (editingNoticeId ? "Saving..." : "Posting...") : editingNoticeId ? "Save notice" : "Publish notice"}
              </button>
            </div>
            {errorText ? <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-700">{errorText}</div> : null}
          </form>
        </SectionCard>
      ) : null}

      {notices.length === 0 ? (
        <EmptyState title="No announcements" description="Post the first notice to activate the board." />
      ) : (
        <div className="space-y-8">
          {urgent.length > 0 ? (
            <SectionCard title="Urgent" description="Priority notices shown at the top">
              <div className="space-y-4">
                {urgent.map((notice) => {
                  const typeInfo = NOTICE_TYPES.find((entry) => entry.value === notice.type) ?? NOTICE_TYPES[0];
                  return (
                    <div key={notice.id} className="relative rounded-2xl border-2 border-rose-300 bg-rose-50/50 p-6 shadow-sm">
                      <div className="absolute left-0 top-0 bottom-0 w-2 rounded-l-2xl bg-rose-500" />
                      <div className="pl-3">
                        <div className="mb-3 flex items-center justify-between gap-4">
                          <h3 className="text-xl font-bold text-slate-900">{notice.title}</h3>
                          <span className="rounded-md border border-rose-200 bg-white px-2.5 py-1 text-xs font-semibold text-rose-600">
                            {new Date(notice.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                          </span>
                        </div>
                        <p className="whitespace-pre-wrap text-slate-700">{notice.content}</p>
                        <div className="mt-4 flex items-center justify-between border-t border-rose-200/60 pt-4 text-xs font-bold text-rose-800">
                          <span>Posted by {notice.authorName}</span>
                          <div className="flex items-center gap-3">
                            <span className="uppercase tracking-widest">{typeInfo.label}</span>
                            {isManager ? (
                              <>
                                <button
                                  type="button"
                                  className="text-rose-700 transition hover:text-rose-900"
                                  onClick={() => startEditingNotice(notice)}
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  className="text-rose-700 transition hover:text-rose-900"
                                  onClick={() => void handleDeleteNotice(notice.id)}
                                  disabled={deletingNoticeId === notice.id}
                                >
                                  {deletingNoticeId === notice.id ? "Deleting..." : "Delete"}
                                </button>
                              </>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </SectionCard>
          ) : null}

          <SectionCard title="Recent notices" description={`${regular.length} standard announcements`}>
            <div className="space-y-4">
              {regular.map((notice) => {
                const typeInfo = NOTICE_TYPES.find((entry) => entry.value === notice.type) ?? NOTICE_TYPES[0];
                return (
                  <div key={notice.id} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                    <div className="mb-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <h3 className="text-lg font-bold text-slate-900">{notice.title}</h3>
                      <span className={`inline-flex w-fit items-center rounded-md px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${typeInfo.color}`}>
                        {typeInfo.label}
                      </span>
                    </div>
                    <p className="mb-4 whitespace-pre-wrap text-sm text-slate-600">{notice.content}</p>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-400">
                      <span>{notice.authorName}</span>
                      <span>•</span>
                      <span>{new Date(notice.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                      {isManager ? (
                        <>
                          <span>•</span>
                          <button
                            type="button"
                            className="text-slate-500 transition hover:text-slate-800"
                            onClick={() => startEditingNotice(notice)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="text-rose-600 transition hover:text-rose-800"
                            onClick={() => void handleDeleteNotice(notice.id)}
                            disabled={deletingNoticeId === notice.id}
                          >
                            {deletingNoticeId === notice.id ? "Deleting..." : "Delete"}
                          </button>
                        </>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </SectionCard>
        </div>
      )}
    </div>
  );
}
