"use client";

import { useState } from "react";
import { useAppSession as useSession } from "@/lib/use-app-session";
import { EmptyState, PageHeader, SectionCard } from "@/components/app/ui";
import { useWorkspaceStore } from "@/lib/workspace-store";

const STATUS_STYLE: Record<string, string> = {
  new: "bg-red-100 text-red-800",
  reviewing: "bg-amber-100 text-amber-800",
  resolved: "bg-emerald-100 text-emerald-800",
};

export default function ComplaintsPage() {
  const { data: session } = useSession();
  const { snapshot, setSnapshot } = useWorkspaceStore();
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [updatingComplaintId, setUpdatingComplaintId] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: "",
    description: "",
    category: "office_issue",
    isAnonymous: true,
  });
  const isManager = session?.user?.role === "manager" || session?.user?.role === "superadmin";

  const complaints = snapshot.complaints;
  const openIssues = complaints.filter((complaint) => complaint.status !== "resolved");
  const resolvedIssues = complaints.filter((complaint) => complaint.status === "resolved");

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
      if (!response.ok) {
        throw new Error(data?.error || "Failed to submit issue.");
      }

      setSnapshot((current) => ({
        ...current,
        complaints: [data.complaint, ...current.complaints.filter((complaint) => complaint.id !== data.complaint.id)],
      }));
      setForm({ title: "", description: "", category: "office_issue", isAnonymous: true });
      setFeedback("Issue submitted successfully.");
    } catch (submissionError) {
      setError(submissionError instanceof Error ? submissionError.message : "Failed to submit issue.");
    } finally {
      setSaving(false);
    }
  };

  const updateComplaintStatus = async (complaintId: string, status: "new" | "reviewing" | "resolved") => {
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
      if (!response.ok) {
        throw new Error(data?.error || "Failed to update issue.");
      }

      setSnapshot((current) => ({
        ...current,
        complaints: current.complaints.map((complaint) =>
          complaint.id === complaintId ? data.complaint : complaint,
        ),
      }));
      setFeedback("Issue status updated.");
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Failed to update issue.");
    } finally {
      setUpdatingComplaintId(null);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <PageHeader
        eyebrow="Issues"
        title={isManager ? "Process employee issues" : "Report an issue"}
        description={
          isManager
            ? "Managers review employee-submitted issues here and update their status as they are being worked on."
            : "Submit issues anonymously or with your name visible. Managers review everything in the workspace."
        }
      />

      {error ? (
        <div className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
          {error}
        </div>
      ) : null}

      {feedback ? (
        <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
          {feedback}
        </div>
      ) : null}

      {/* Grid wrapper with items-start to fix vertical alignment issues */}
      <div className="mt-6 grid items-start gap-8 md:grid-cols-2">
        
        {/* LEFT COLUMN */}
        <div className="flex flex-col gap-6">
          {isManager ? (
            <SectionCard
              title="Manager actions"
              description="Managers cannot create new issues. They only review and update employee issues."
            >
              <div className="space-y-4">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4">
                  <p className="text-sm font-semibold text-slate-700">Unresolved issues: {openIssues.length}</p>
                  <p className="mt-1 text-xs text-slate-500">Move items from new to reviewing to resolved as work progresses.</p>
                </div>
                <div className="rounded-2xl border border-emerald-100 bg-emerald-50/40 px-4 py-4">
                  <p className="text-sm font-semibold text-emerald-700">Resolved issues: {resolvedIssues.length}</p>
                  <p className="mt-1 text-xs text-emerald-600">Completed items remain visible in the recent history section.</p>
                </div>
              </div>
            </SectionCard>
          ) : (
            <SectionCard
              title="New report"
              description="Choose whether managers see your name with this report."
            >
                              <fieldset className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
                  <legend className="sr-only">Visibility</legend>
                  <p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-500">Who can see it is from you?</p>
                  <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-transparent bg-white px-3 py-2.5 has-[:checked]:border-emerald-300 has-[:checked]:bg-emerald-50/50">
                    <input
                      type="radio"
                      name="report-visibility"
                      className="mt-1 shrink-0"
                      checked={form.isAnonymous}
                      onChange={() => setForm({ ...form, isAnonymous: true })}
                    />
                    <span>
                      <span className="block text-sm font-semibold text-slate-900">Anonymous</span>
                      <span className="text-xs text-slate-500">Managers see the issue only, not your name.</span>
                    </span>
                  </label>
                  <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-transparent bg-white px-3 py-2.5 has-[:checked]:border-emerald-300 has-[:checked]:bg-emerald-50/50">
                    <input
                      type="radio"
                      name="report-visibility"
                      className="mt-1 shrink-0"
                      checked={!form.isAnonymous}
                      onChange={() => setForm({ ...form, isAnonymous: false })}
                    />
                    <span>
                      <span className="block text-sm font-semibold text-slate-900">Show my identity</span>
                      <span className="text-xs text-slate-500">Your name is attached so follow-up is easier.</span>
                    </span>
                  </label>
                </fieldset>
              <form onSubmit={handleAdd} className="space-y-4">
                <div className="input-shell">
                  <label className="input-label">Subject</label>
                  <input className="input-control" value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="AC broken in meeting room" />
                </div>
                <div className="input-shell">
                  <label className="input-label">Details</label>
                  <textarea className="input-control min-h-28 resize-y" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Please provide specific details..." />
                </div>
                <div className="input-shell">
                  <label className="input-label">Category</label>
                  <select className="input-control" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
                    <option value="office_issue">Office issue</option>
                    <option value="hr_issue">HR issue</option>
                    <option value="technical_issue">Technical issue</option>
                    <option value="management_issue">Management issue</option>
                  </select>
                </div>
                {/* <fieldset className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50/80 p-4">
                  <legend className="sr-only">Visibility</legend>
                  <p className="text-xs font-bold uppercase tracking-[0.2em] text-slate-500">Who can see it is from you?</p>
                  <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-transparent bg-white px-3 py-2.5 has-[:checked]:border-emerald-300 has-[:checked]:bg-emerald-50/50">
                    <input
                      type="radio"
                      name="report-visibility"
                      className="mt-1 shrink-0"
                      checked={form.isAnonymous}
                      onChange={() => setForm({ ...form, isAnonymous: true })}
                    />
                    <span>
                      <span className="block text-sm font-semibold text-slate-900">Anonymous</span>
                      <span className="text-xs text-slate-500">Managers see the issue only, not your name.</span>
                    </span>
                  </label>
                  <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-transparent bg-white px-3 py-2.5 has-[:checked]:border-emerald-300 has-[:checked]:bg-emerald-50/50">
                    <input
                      type="radio"
                      name="report-visibility"
                      className="mt-1 shrink-0"
                      checked={!form.isAnonymous}
                      onChange={() => setForm({ ...form, isAnonymous: false })}
                    />
                    <span>
                      <span className="block text-sm font-semibold text-slate-900">Show my identity</span>
                      <span className="text-xs text-slate-500">Your name is attached so follow-up is easier.</span>
                    </span>
                  </label>
                </fieldset> */}
                <div className="flex justify-end pt-2">
                  <button type="submit" disabled={saving} className="cta-primary">
                    {saving ? "Submitting..." : "Submit"}
                  </button>
                </div>
              </form>
            </SectionCard>
          )}
        </div>

        {/* RIGHT COLUMN */}
        <div className="flex flex-col gap-6">
          <SectionCard title="Open issues" description={`${openIssues.length} unresolved reports`}>
            {openIssues.length === 0 ? (
              <EmptyState title="No open issues" description="New reports will appear here immediately." />
            ) : (
              <div className="space-y-4">
                {openIssues.map((complaint) => (
                  <div key={complaint.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                    <div className="mb-2 flex items-start justify-between gap-4">
                      <h4 className="font-bold leading-tight text-slate-900">{complaint.title}</h4>
                      {isManager ? (
                        <select
                          disabled={updatingComplaintId === complaint.id}
                          className={`rounded-md border px-2 py-1 text-[10px] font-bold uppercase tracking-wider ${STATUS_STYLE[complaint.status]}`}
                          value={complaint.status}
                          onChange={(event) =>
                            void updateComplaintStatus(
                              complaint.id,
                              event.target.value as "new" | "reviewing" | "resolved",
                            )
                          }
                        >
                          <option value="new">new</option>
                          <option value="reviewing">reviewing</option>
                          <option value="resolved">resolved</option>
                        </select>
                      ) : (
                        <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${STATUS_STYLE[complaint.status]}`}>
                          {complaint.status}
                        </span>
                      )}
                    </div>
                    <p className="mb-3 text-sm text-slate-600">{complaint.description}</p>
                    <div className="flex items-center justify-between gap-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      <span>{complaint.category.replace("_", " ")}</span>
                      <span>{new Date(complaint.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>

          {resolvedIssues.length > 0 ? (
            <SectionCard title="Recently resolved" description="Latest completed items">
              <div className="space-y-3">
                {resolvedIssues.slice(0, 5).map((complaint) => (
                  <div key={complaint.id} className="rounded-xl border border-emerald-100 bg-emerald-50/30 p-4">
                    <h4 className="text-sm font-bold text-slate-800">{complaint.title}</h4>
                    <span className="mt-1 block text-xs font-semibold text-emerald-600">Resolved</span>
                  </div>
                ))}
              </div>
            </SectionCard>
          ) : null}
        </div>
      </div>
    </div>
  );
}
