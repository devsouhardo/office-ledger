"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BellRing, CheckCheck, RefreshCw } from "lucide-react";
import { EmptyState, PageHeader, SectionCard, StatusBadge } from "@/components/app/ui";

type NotificationItem = { id: string; title: string; message: string; href?: string | null; status: "unread" | "read"; sourceType: string; createdAt: string };

export default function NotificationsPage() {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    const response = await fetch("/api/notifications", { cache: "no-store" });
    const data = await response.json();
    if (!response.ok) setError(data.error || "Failed to load notifications.");
    else setItems(data.notifications ?? []);
    setLoading(false);
  };

  useEffect(() => {
    void Promise.resolve().then(load);
  }, []);

  const markAllRead = async () => {
    await fetch("/api/notifications", { method: "PATCH" });
    await load();
  };

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <PageHeader eyebrow="Notifications" title="Updates" description="Source-based updates from meetings, holidays, leave decisions, announcements, and membership actions." actions={<><button className="cta-secondary" onClick={() => void load()}><RefreshCw className="h-4 w-4" /> Refresh</button><button className="cta-primary" onClick={() => void markAllRead()}><CheckCheck className="h-4 w-4" /> Mark all read</button></>} />
      {error ? <p className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{error}</p> : null}
      <SectionCard title="Recent notifications" description="Unread items are highlighted until you mark them as read.">
        {loading ? <EmptyState title="Loading notifications" description="Checking recent workspace updates." /> : null}
        {!loading && items.length === 0 ? <EmptyState title="No notifications yet" description="Meetings, holiday changes, and decisions will appear here." /> : null}
        <div className="space-y-3">
          {items.map((item) => (
            <div key={item.id} className={`rounded-3xl border p-4 ${item.status === "unread" ? "border-cyan-200 bg-cyan-50/70" : "border-slate-200 bg-white/70"}`}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-slate-900">{item.title}</p>
                  <p className="mt-1 text-sm leading-6 text-slate-600">{item.message}</p>
                  <p className="mt-2 text-xs text-slate-400">{new Date(item.createdAt).toLocaleString()}</p>
                </div>
                <StatusBadge label={item.status === "unread" ? "Unread" : "Read"} tone={item.status === "unread" ? "sky" : "slate"} />
              </div>
              {item.href ? <Link href={item.href} className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-[#196680]"><BellRing className="h-4 w-4" /> Open source</Link> : null}
            </div>
          ))}
        </div>
      </SectionCard>
    </div>
  );
}
