"use client";

import { useEffect, useState } from "react";
import { useAppSession as useSession } from "@/lib/use-app-session";
import { PageHeader, SectionCard, StatusBadge } from "@/components/app/ui";

type MembershipInfo = {
  employeeId?: string;
  department?: string;
  designation?: string;
  joiningDate?: string | null;
  role?: string;
  status?: string;
} | null;

export default function MyProfilePage() {
  const { data: session, update } = useSession();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ name: "", phone: "" });
  const [membership, setMembership] = useState<MembershipInfo>(null);

  useEffect(() => {
    setForm({ name: session?.user?.name ?? "", phone: "" });
  }, [session?.user?.name]);

  useEffect(() => {
    let cancelled = false;
    async function loadMembership() {
      const response = await fetch("/api/memberships/current", { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json();
      if (!cancelled) {
        setMembership(data.membership ?? null);
        setForm((current) => ({ ...current, phone: data.user?.phone ?? current.phone }));
      }
    }
    void loadMembership();
    return () => { cancelled = true; };
  }, []);

  const saveProfile = async () => {
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/me/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Failed to update profile.");
        return;
      }
      await update?.({ name: data.user.name });
      setEditing(false);
    } catch {
      setError("Failed to update profile.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <PageHeader eyebrow="Personal profile" title="My Profile" description="Your personal account is separate from company employment records." />

      <SectionCard
        title="Account identity"
        description="You can edit your own name and phone. Email stays read-only for now."
        action={!editing ? <button className="cta-primary" onClick={() => setEditing(true)}>Edit profile</button> : null}
      >
        <div className="grid gap-4 md:grid-cols-2">
          <div className="surface-muted p-4">
            <p className="input-label">Name</p>
            {editing ? <input className="input-control mt-2" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} /> : <p className="font-semibold text-slate-900">{session?.user?.name ?? "Not available"}</p>}
          </div>
          <div className="surface-muted p-4">
            <p className="input-label">Email</p>
            <p className="font-semibold text-slate-900">{session?.user?.email ?? "Not available"}</p>
          </div>
          <div className="surface-muted p-4">
            <p className="input-label">Phone</p>
            {editing ? <input className="input-control mt-2" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} placeholder="Contact number" /> : <p className="font-semibold text-slate-900">{form.phone || "Not added"}</p>}
          </div>
          <div className="surface-muted p-4">
            <p className="input-label">Access</p>
            <StatusBadge label={session?.user?.activeMembershipId ? "Active membership" : "Onboarding required"} tone={session?.user?.activeMembershipId ? "emerald" : "amber"} />
          </div>
        </div>
        {editing ? <div className="mt-5 flex flex-wrap gap-3"><button className="cta-primary" disabled={saving} onClick={saveProfile}>{saving ? "Saving..." : "Save changes"}</button><button className="cta-secondary" disabled={saving} onClick={() => { setEditing(false); setError(""); }}>Cancel</button></div> : null}
        {error ? <p className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{error}</p> : null}
      </SectionCard>

      <SectionCard title="Company information" description="These employment fields are saved on your company membership and can only be changed by a manager.">
        <div className="grid gap-4 md:grid-cols-3">
          <div className="surface-muted p-4"><p className="input-label">Employee ID</p><p className="font-semibold text-slate-900">{membership?.employeeId || "Not assigned"}</p></div>
          <div className="surface-muted p-4"><p className="input-label">Department</p><p className="font-semibold text-slate-900">{membership?.department || "Not assigned"}</p></div>
          <div className="surface-muted p-4"><p className="input-label">Designation</p><p className="font-semibold text-slate-900">{membership?.designation || "Not assigned"}</p></div>
          <div className="surface-muted p-4"><p className="input-label">Role</p><p className="font-semibold text-slate-900">{membership?.role || "No active role"}</p></div>
          <div className="surface-muted p-4"><p className="input-label">Membership status</p><StatusBadge label={membership?.status || "No membership"} tone={membership?.status === "active" ? "emerald" : "amber"} /></div>
        </div>
      </SectionCard>
    </div>
  );
}
