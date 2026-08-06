"use client";

import { useCallback, useEffect, useState } from "react";
import {
  EmptyState,
  InlineAlert,
  ListSkeleton,
  MetricStrip,
  PageContainer,
  PageHeader,
  SectionCard,
} from "@/components/app/ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAppSession as useSession } from "@/lib/use-app-session";
import { cn } from "@/lib/utils";
import { updateWorkspaceSnapshot, useWorkspaceSlice } from "@/lib/workspace-store";

const STATUS_TONE: Record<string, string> = {
  new: "badge-danger",
  reviewing: "badge-warning",
  resolved: "badge-success",
};

const selectClass =
  "flex h-9 w-full rounded-md border border-[var(--color-input)] bg-[var(--color-card)] px-3 py-1 text-base shadow-sm sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]";

export default function ComplaintsPage() {
  const { data: session } = useSession();
  const snapshot = { complaints: useWorkspaceSlice("complaints") };
  const setSnapshot = updateWorkspaceSnapshot;
  const [initialLoading, setInitialLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [updatingComplaintId, setUpdatingComplaintId] = useState<string | null>(null);
  const [flashComplaintId, setFlashComplaintId] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: "",
    description: "",
    category: "office_issue",
    isAnonymous: true,
  });

  const loadComplaints = useCallback(async () => {
    try {
      const response = await fetch("/api/complaints", { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json().catch(() => null);
      if (!Array.isArray(data?.complaints)) return;
      setSnapshot((current) => ({ ...current, complaints: data.complaints }));
    } finally {
      setInitialLoading(false);
    }
  }, [setSnapshot]);

  useEffect(() => {
    void loadComplaints();
  }, [loadComplaints]);

  const isManager = session?.user?.role === "manager" || session?.user?.role === "superadmin";
  const complaints = snapshot.complaints;
  const openIssues = complaints.filter((c) => c.status !== "resolved");
  const resolvedIssues = complaints.filter((c) => c.status === "resolved");

  const handleAdd = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setFeedback("");
    const title = form.title.trim();
    const description = form.description.trim();
    if (!title || !description) {
      setError("Subject and details are required.");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/complaints", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          category: form.category,
          isAnonymous: form.isAnonymous,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Failed to submit issue.");
      setSnapshot((current) => ({
        ...current,
        complaints: [
          data.complaint,
          ...current.complaints.filter((c) => c.id !== data.complaint.id),
        ],
      }));
      setForm({ title: "", description: "", category: "office_issue", isAnonymous: true });
      setFeedback("Issue submitted successfully.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit issue.");
    } finally {
      setSaving(false);
    }
  };

  const updateStatus = async (complaintId: string, status: "new" | "reviewing" | "resolved") => {
    setError("");
    setFeedback("");
    setUpdatingComplaintId(complaintId);
    try {
      const response = await fetch("/api/complaints", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ complaintId, status }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Failed to update issue.");
      setSnapshot((current) => ({
        ...current,
        complaints: current.complaints.map((c) => (c.id === complaintId ? data.complaint : c)),
      }));
      setFeedback("Issue status updated.");
      setFlashComplaintId(complaintId);
      setTimeout(() => setFlashComplaintId((id) => (id === complaintId ? null : id)), 800);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update issue.");
    } finally {
      setUpdatingComplaintId(null);
    }
  };

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Issues"
        title={isManager ? "Process employee issues" : "Report an issue"}
        description={
          isManager
            ? "Review employee-submitted issues and update their status."
            : "Submit issues anonymously or with your name visible. Managers review everything in the workspace."
        }
      />

      {error ? <InlineAlert tone="danger">{error}</InlineAlert> : null}
      {feedback ? <InlineAlert tone="success">{feedback}</InlineAlert> : null}

      {isManager ? (
        <div className="space-y-5">
          <SectionCard
            title="Issue tracker"
            description="Move items from new → reviewing → resolved."
          >
            <MetricStrip
              metrics={[
                {
                  label: "New",
                  value: complaints.filter((c) => c.status === "new").length,
                  tone: "danger",
                },
                {
                  label: "Reviewing",
                  value: complaints.filter((c) => c.status === "reviewing").length,
                  tone: "warning",
                },
                { label: "Resolved", value: resolvedIssues.length, tone: "success" },
                { label: "Total", value: complaints.length, tone: "muted" },
              ]}
            />
          </SectionCard>

          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
            <div className="space-y-5">
              <SectionCard
                title="Open issues"
                description={`${openIssues.length} unresolved reports`}
              >
                {initialLoading ? (
                  <ListSkeleton rows={3} />
                ) : openIssues.length === 0 ? (
                  <EmptyState
                    title="No open issues"
                    description="New reports will appear here immediately."
                  />
                ) : (
                  <div className="space-y-3">
                    {openIssues.map((complaint) => {
                      const cardClass =
                        {
                          new: "border-[var(--color-danger-border)] bg-[var(--color-danger-surface)]",
                          reviewing:
                            "border-[var(--color-warning-border)] bg-[var(--color-warning-surface)]",
                          resolved:
                            "border-[var(--color-success-border)] bg-[var(--color-success-surface)]",
                        }[complaint.status] ??
                        "border-[var(--color-border)] bg-[var(--color-card)]";
                      return (
                        <div
                          key={complaint.id}
                          className={cn(
                            "rounded-lg border p-4 transition-all duration-150",
                            cardClass,
                            flashComplaintId === complaint.id && "animate-success-flash",
                          )}
                        >
                          <div className="mb-2 flex items-start justify-between gap-3">
                            <h4 className="text-sm font-semibold text-[var(--color-foreground)]">
                              {complaint.title}
                            </h4>
                            <select
                              disabled={updatingComplaintId === complaint.id}
                              className={cn(
                                "rounded border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider",
                                STATUS_TONE[complaint.status],
                              )}
                              value={complaint.status}
                              onChange={(e) =>
                                void updateStatus(
                                  complaint.id,
                                  e.target.value as "new" | "reviewing" | "resolved",
                                )
                              }
                            >
                              <option value="new">new</option>
                              <option value="reviewing">reviewing</option>
                              <option value="resolved">resolved</option>
                            </select>
                          </div>
                          <p className="mb-3 text-sm text-[var(--color-muted-foreground)]">
                            {complaint.description}
                          </p>
                          <div className="flex items-center justify-between gap-3 text-[10px] text-[var(--color-muted-foreground)]">
                            <span className="font-medium">
                              {complaint.category.replace("_", " ")}
                            </span>
                            <span>
                              {new Date(complaint.createdAt).toLocaleDateString("en-US", {
                                month: "short",
                                day: "numeric",
                              })}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </SectionCard>
            </div>

            <div className="space-y-5">
              {resolvedIssues.length > 0 && (
                <SectionCard title="Recently resolved" description="Latest completed items">
                  <div className="space-y-2">
                    {resolvedIssues.slice(0, 5).map((complaint) => (
                      <div
                        key={complaint.id}
                        className="rounded-lg border border-[var(--color-success-border)] bg-[var(--color-success-muted)] p-3"
                      >
                        <p className="text-sm font-medium text-[var(--color-success-text)]">
                          {complaint.title}
                        </p>
                        <span className="text-xs font-medium text-[var(--color-success-text)]">
                          Resolved
                        </span>
                      </div>
                    ))}
                  </div>
                </SectionCard>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid items-start gap-5 md:grid-cols-2">
          <div className="space-y-5">
            <SectionCard
              title="New report"
              description="Choose whether managers see your name with this report."
            >
              <fieldset className="mb-4 space-y-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/30 p-3">
                <legend className="sr-only">Visibility</legend>
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">
                  Visibility
                </p>
                {[
                  {
                    value: true,
                    label: "Anonymous",
                    desc: "Managers see the issue only, not your name.",
                  },
                  {
                    value: false,
                    label: "Show my identity",
                    desc: "Your name is attached for easier follow-up.",
                  },
                ].map((opt) => (
                  <label
                    key={String(opt.value)}
                    className={cn(
                      "flex cursor-pointer items-start gap-3 rounded-md border p-3 transition-colors",
                      form.isAnonymous === opt.value
                        ? "border-[var(--color-primary)]/40 bg-[var(--color-primary)]/5"
                        : "border-[var(--color-border)] hover:bg-[var(--color-accent)]",
                    )}
                  >
                    <input
                      type="radio"
                      name="report-visibility"
                      className="mt-0.5 shrink-0 accent-[var(--color-primary)]"
                      checked={form.isAnonymous === opt.value}
                      onChange={() => setForm({ ...form, isAnonymous: opt.value })}
                    />
                    <span>
                      <span className="block text-sm font-medium text-[var(--color-foreground)]">
                        {opt.label}
                      </span>
                      <span className="text-xs text-[var(--color-muted-foreground)]">
                        {opt.desc}
                      </span>
                    </span>
                  </label>
                ))}
              </fieldset>

              <form onSubmit={handleAdd} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="complaint-title">Subject</Label>
                  <Input
                    id="complaint-title"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="AC broken in meeting room"
                    maxLength={200}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="complaint-desc">Details</Label>
                  <Textarea
                    id="complaint-desc"
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    placeholder="Please provide specific details..."
                    className="min-h-[6rem]"
                    maxLength={5000}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="complaint-cat">Category</Label>
                  <select
                    id="complaint-cat"
                    className={selectClass}
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                  >
                    <option value="office_issue">Office issue</option>
                    <option value="hr_issue">HR issue</option>
                    <option value="technical_issue">Technical issue</option>
                    <option value="management_issue">Management issue</option>
                  </select>
                </div>
                <div className="flex justify-end">
                  <Button type="submit" disabled={saving}>
                    {saving ? "Submitting..." : "Submit"}
                  </Button>
                </div>
              </form>
            </SectionCard>
          </div>

          <div className="space-y-5">
            <SectionCard
              title="Open issues"
              description={`${openIssues.length} unresolved reports`}
            >
              {initialLoading ? (
                <ListSkeleton rows={3} />
              ) : openIssues.length === 0 ? (
                <EmptyState
                  title="No open issues"
                  description="New reports will appear here immediately."
                />
              ) : (
                <div className="space-y-3">
                  {openIssues.map((complaint) => {
                    const cardClass =
                      {
                        new: "border-[var(--color-danger-border)] bg-[var(--color-danger-surface)]",
                        reviewing:
                          "border-[var(--color-warning-border)] bg-[var(--color-warning-surface)]",
                        resolved:
                          "border-[var(--color-success-border)] bg-[var(--color-success-surface)]",
                      }[complaint.status] ?? "border-[var(--color-border)] bg-[var(--color-card)]";
                    return (
                      <div
                        key={complaint.id}
                        className={cn(
                          "rounded-lg border p-4 transition-all duration-150",
                          cardClass,
                        )}
                      >
                        <div className="mb-2 flex items-start justify-between gap-3">
                          <h4 className="text-sm font-semibold text-[var(--color-foreground)]">
                            {complaint.title}
                          </h4>
                          <Badge className={cn("text-[10px]", STATUS_TONE[complaint.status])}>
                            {complaint.status}
                          </Badge>
                        </div>
                        <p className="mb-3 text-sm text-[var(--color-muted-foreground)]">
                          {complaint.description}
                        </p>
                        <div className="flex items-center justify-between gap-3 text-[10px] text-[var(--color-muted-foreground)]">
                          <span className="font-medium">
                            {complaint.category.replace("_", " ")}
                          </span>
                          <span>
                            {new Date(complaint.createdAt).toLocaleDateString("en-US", {
                              month: "short",
                              day: "numeric",
                            })}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </SectionCard>

            {resolvedIssues.length > 0 && (
              <SectionCard title="Recently resolved" description="Latest completed items">
                <div className="space-y-2">
                  {resolvedIssues.slice(0, 5).map((complaint) => (
                    <div
                      key={complaint.id}
                      className="rounded-lg border border-[var(--color-success-border)] bg-[var(--color-success-muted)] p-3"
                    >
                      <p className="text-sm font-medium text-[var(--color-success-text)]">
                        {complaint.title}
                      </p>
                      <span className="text-xs font-medium text-[var(--color-success-text)]">
                        Resolved
                      </span>
                    </div>
                  ))}
                </div>
              </SectionCard>
            )}
          </div>
        </div>
      )}
    </PageContainer>
  );
}
