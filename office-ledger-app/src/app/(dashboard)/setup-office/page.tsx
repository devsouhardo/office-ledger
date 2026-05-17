"use client";

import { useEffect, useMemo, useState } from "react";
import { useAppSession as useSession } from "@/lib/use-app-session";
import { useRouter } from "next/navigation";
import { Building2, CheckCircle2, KeyRound, RefreshCw, ShieldAlert } from "lucide-react";
import { EmptyState, PageHeader, SectionCard, StatusBadge } from "@/components/app/ui";
import { getDashboardPathForRole } from "@/lib/navigation";
import { useWorkspaceStore } from "@/lib/workspace-store";

type WeekendDay = 0 | 1 | 2 | 3 | 4 | 5 | 6;
type Mode = "choose" | "join" | "create";

type MembershipState = {
  membership: null | {
    id: string;
    role: "manager" | "employee";
    status: "active" | "pending" | "rejected" | "deactivated";
    organizationId: string;
    locationId: string;
  };
  organization: null | { id: string; name: string; billingEmail?: string };
  location: null | { id: string; name: string; address?: string; inviteCode?: string };
};

const dayOptions: Array<{ value: WeekendDay; label: string }> = [
  { value: 0, label: "Sun" },
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
];

export default function SetupOfficePage() {
  const { data: session, status, update } = useSession();
  const { setSnapshot } = useWorkspaceStore();
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("choose");
  const [state, setState] = useState<MembershipState | null>(null);
  const [loadingState, setLoadingState] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState<null | { organizationName: string; workspaceName: string }>(null);
  const [createStep, setCreateStep] = useState(0);

  const [createForm, setCreateForm] = useState({
    companyName: "",
    billingEmail: "",
    workspaceName: "",
    address: "",
    timezone: "Asia/Dhaka",
    officeStartTime: "09:00",
    officeEndTime: "17:30",
    weekendDays: [5, 6] as WeekendDay[],
    lateThresholdMinutes: "15",
    remoteWorkAllowed: true,
    remoteDaysPerWeek: "2",
    requireManagerApproval: true,
    paidLeaveEnabled: true,
    paidSickLeavesPerYear: "10",
    paidCasualLeavesPerYear: "10",
    capacity: "",
  });
  const [joinForm, setJoinForm] = useState({ inviteCode: "", employeeId: "", department: "", designation: "", joiningDate: "" });

  const activeMembership = state?.membership?.status === "active" ? state.membership : null;
  const pendingMembership = state?.membership?.status === "pending" ? state.membership : null;
  const rejectedMembership = state?.membership?.status === "rejected" ? state.membership : null;
  const deactivatedMembership = state?.membership?.status === "deactivated" ? state.membership : null;

  const steps = useMemo(() => ["Company", "Attendance", "Remote", "Leave", "Review"], []);

  useEffect(() => {
    let cancelled = false;
    async function loadState() {
      if (status !== "authenticated") return;
      try {
        const response = await fetch("/api/memberships/current", { cache: "no-store" });
        const data = await response.json();
        if (!cancelled) setState(data);
      } finally {
        if (!cancelled) setLoadingState(false);
      }
    }
    void loadState();
    return () => { cancelled = true; };
  }, [status]);

  useEffect(() => {
    if (activeMembership) {
      const role = activeMembership.role;
      router.replace(getDashboardPathForRole(role, true));
    }
  }, [activeMembership, router]);

  const updateCreateForm = (patch: Partial<typeof createForm>) => {
    setError("");
    setCreateForm((current) => ({ ...current, ...patch }));
  };

  const toggleWeekendDay = (day: WeekendDay) => {
    setCreateForm((current) => {
      const exists = current.weekendDays.includes(day);
      return {
        ...current,
        weekendDays: exists ? current.weekendDays.filter((entry) => entry !== day) : [...current.weekendDays, day].sort((left, right) => left - right),
      };
    });
  };

  const syncWorkspaceToClient = async (workspace: {
    id: string;
    name: string;
    address?: string;
    timezone?: string;
    inviteCode?: string;
    capacity?: number;
    organizationId?: string;
    membershipId?: string;
    role?: "manager" | "employee";
  }) => {
    setSnapshot((current) => ({
      ...current,
      office: {
        ...current.office,
        name: workspace.name,
        address: workspace.address ?? current.office.address,
        region: workspace.address ?? current.office.region,
        timezone: workspace.timezone ?? current.office.timezone,
        inviteCode: workspace.inviteCode ?? current.office.inviteCode,
        capacity: workspace.capacity ?? 0,
        onboardingComplete: true,
      },
      joinedUserIds: session?.user?.appUserId ? Array.from(new Set([...current.joinedUserIds, session.user.appUserId])) : current.joinedUserIds,
    }));

    await update?.({
      organizationId: workspace.organizationId,
      locationId: workspace.id,
      activeMembershipId: workspace.membershipId,
      role: workspace.role ?? "manager",
      effectiveRole: workspace.role ?? "manager",
      membershipStatus: "active",
      isSupermanager: true,
    });
  };

  const previewInvite = async () => {
    setError("");
    setPreview(null);
    const inviteCode = joinForm.inviteCode.trim().toUpperCase();
    if (inviteCode.length !== 6) {
      setError("Enter a valid 6-character invite code.");
      return;
    }
    setLoading(true);
    try {
      const response = await fetch("/api/workspaces/join/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inviteCode }),
      });
      const data = await response.json();
      if (!response.ok) setError(data.error || "Could not preview invite code.");
      else setPreview(data.preview);
    } catch {
      setError("Could not preview invite code.");
    } finally {
      setLoading(false);
    }
  };

  const submitJoin = async () => {
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const response = await fetch("/api/workspaces/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(joinForm),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Failed to send join request.");
      } else {
        setState({
          membership: {
            id: data.workspace.membershipId,
            role: data.workspace.role,
            status: data.workspace.status,
            organizationId: data.workspace.organizationId,
            locationId: data.workspace.id,
          },
          organization: { id: data.workspace.organizationId, name: preview?.organizationName ?? "Organization" },
          location: { id: data.workspace.id, name: data.workspace.name, address: data.workspace.address },
        });
        setMessage(data.message || "Your join request is waiting for manager approval.");
      }
    } catch {
      setError("Failed to send join request.");
    } finally {
      setLoading(false);
    }
  };

  const submitCreate = async () => {
    setError("");
    setLoading(true);
    try {
      const response = await fetch("/api/organizations/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...createForm,
          workspaceName: createForm.companyName,
          lateThresholdMinutes: Number(createForm.lateThresholdMinutes),
          remoteDaysPerWeek: createForm.remoteWorkAllowed ? Number(createForm.remoteDaysPerWeek) : 0,
          paidSickLeavesPerYear: createForm.paidLeaveEnabled ? Number(createForm.paidSickLeavesPerYear) : 0,
          paidCasualLeavesPerYear: createForm.paidLeaveEnabled ? Number(createForm.paidCasualLeavesPerYear) : 0,
          capacity: createForm.capacity ? Number(createForm.capacity) : undefined,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Failed to create organization.");
      } else {
        await syncWorkspaceToClient({ ...data.workspace, role: "manager" });
        setState({
          membership: {
            id: data.workspace.membershipId,
            role: "manager",
            status: "active",
            organizationId: data.workspace.organizationId,
            locationId: data.workspace.id,
          },
          organization: { id: data.workspace.organizationId, name: data.workspace.companyName ?? createForm.companyName },
          location: { id: data.workspace.id, name: data.workspace.name, address: data.workspace.address, inviteCode: data.workspace.inviteCode },
        });
        router.replace("/manager-dashboard");
      }
    } catch {
      setError("Failed to create organization.");
    } finally {
      setLoading(false);
    }
  };

  if (status === "loading" || loadingState) {
    return <div className="p-8 text-center text-slate-500">Loading workspace setup...</div>;
  }

  const blockedState = pendingMembership || rejectedMembership || deactivatedMembership;

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <PageHeader
        eyebrow="Workspace onboarding"
        title={`Welcome, ${session?.user?.name ?? "team"}`}
        description="Start with a personal account. Then request access to an existing organization or create a new one."
      />

      {blockedState ? (
        <SectionCard title={pendingMembership ? "Waiting for approval" : rejectedMembership ? "Request not approved" : "Access deactivated"}>
          <div className="space-y-5">
            <StatusBadge tone={pendingMembership ? "amber" : "rose"} label={pendingMembership ? "Pending" : rejectedMembership ? "Rejected" : "Deactivated"} />
            <p className="max-w-2xl text-sm leading-6 text-slate-600">
              {pendingMembership
                ? "Your join request is waiting for manager approval. You cannot access dashboard modules until approved."
                : rejectedMembership
                  ? "Your previous join request was not approved. You can try another invite code or create your own organization."
                  : "Your access to this organization has been deactivated. Contact management if this is a mistake."}
            </p>
            {state?.organization || state?.location ? (
              <div className="rounded-2xl border border-slate-200 bg-white/70 p-4 text-sm text-slate-600">
                <p><span className="font-semibold text-slate-900">Organization:</span> {state.organization?.name ?? "Unknown"}</p>
                <p><span className="font-semibold text-slate-900">Workspace:</span> {state.location?.name ?? "Unknown"}</p>
              </div>
            ) : null}
            {!pendingMembership ? (
              <div className="flex flex-wrap gap-3">
                <button className="cta-primary" onClick={() => { setMode("join"); setState({ membership: null, organization: null, location: null }); }}>Try another invite code</button>
                <button className="cta-secondary" onClick={() => { setMode("create"); setState({ membership: null, organization: null, location: null }); }}>Create organization</button>
              </div>
            ) : (
              <button className="cta-secondary" onClick={() => window.location.reload()}><RefreshCw className="h-4 w-4" /> Refresh status</button>
            )}
          </div>
        </SectionCard>
      ) : mode === "choose" ? (
        <div className="grid gap-6 md:grid-cols-2">
          <SectionCard title="Join organization" description="Use the invite code shared by your manager. Access still requires approval.">
            <button className="cta-primary" onClick={() => setMode("join")}><KeyRound className="h-4 w-4" /> Join with code</button>
          </SectionCard>
          <SectionCard title="Create organization" description="Set up a new company workspace. You become the organization owner internally.">
            <button className="cta-primary" onClick={() => setMode("create")}><Building2 className="h-4 w-4" /> Create organization</button>
          </SectionCard>
        </div>
      ) : null}

      {mode === "join" && !blockedState ? (
        <SectionCard title="Request to join" description="Preview the organization before creating a pending join request.">
          <div className="space-y-5">
            <div className="input-shell">
              <label className="input-label">Invite code</label>
              <input className="input-control text-center text-lg font-semibold tracking-[0.35em] uppercase" value={joinForm.inviteCode} maxLength={6} onChange={(event) => { setPreview(null); setJoinForm((current) => ({ ...current, inviteCode: event.target.value.toUpperCase() })); }} placeholder="ABC123" />
            </div>
            {!preview ? <button className="cta-primary" disabled={loading} onClick={previewInvite}>{loading ? "Checking..." : "Preview organization"}</button> : null}

            {preview ? (
              <div className="space-y-5 rounded-3xl border border-emerald-200 bg-emerald-50/60 p-5">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-1 h-5 w-5 text-emerald-700" />
                  <div>
                    <p className="font-semibold text-slate-900">{preview.organizationName}</p>
                    <p className="text-sm text-slate-600">Workspace: {preview.workspaceName}</p>
                  </div>
                </div>
                <div className="grid gap-4 md:grid-cols-3">
                  <div className="input-shell bg-white/70"><label className="input-label">Employee ID</label><input className="input-control" value={joinForm.employeeId} onChange={(event) => setJoinForm((current) => ({ ...current, employeeId: event.target.value }))} placeholder="EMP123" /></div>
                  <div className="input-shell bg-white/70"><label className="input-label">Department</label><input className="input-control" value={joinForm.department} onChange={(event) => setJoinForm((current) => ({ ...current, department: event.target.value }))} placeholder="Human Resource" /></div>
                  <div className="input-shell bg-white/70"><label className="input-label">Designation</label><input className="input-control" value={joinForm.designation} onChange={(event) => setJoinForm((current) => ({ ...current, designation: event.target.value }))} placeholder="Accounts Executive" /></div>
                </div>
                <p className="text-xs font-semibold text-slate-500">Write full department names, not abbreviations. Correct: Human Resource, not HR.</p>
                <div className="input-shell bg-white/70"><label className="input-label">Joining date, optional</label><input className="input-control" type="date" value={joinForm.joiningDate} onChange={(event) => setJoinForm((current) => ({ ...current, joiningDate: event.target.value }))} /></div>
                <button className="cta-primary" disabled={loading} onClick={submitJoin}>{loading ? "Sending request..." : "Request to join"}</button>
              </div>
            ) : null}
          </div>
        </SectionCard>
      ) : null}

      {mode === "create" && !blockedState ? (
        <SectionCard title="Create organization" description="Complete each setup step, then review before creating records.">
          <div className="mb-7 space-y-3">
            <div className="grid grid-cols-5 gap-2" aria-label="Create organization progress">
              {steps.map((step, index) => (
                <button
                  key={step}
                  type="button"
                  onClick={() => setCreateStep(index)}
                  className={`h-2.5 rounded-full transition-all ${index <= createStep ? "bg-emerald-500 shadow-sm shadow-emerald-200" : "bg-slate-200"}`}
                  title={step}
                  aria-label={step}
                />
              ))}
            </div>
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-400">Step {createStep + 1} of {steps.length}</p>
          </div>

          <div className="space-y-5">
            {createStep === 0 ? <div className="grid gap-4 md:grid-cols-2"><div className="input-shell"><label className="input-label">Company name</label><input className="input-control" value={createForm.companyName} onChange={(event) => updateCreateForm({ companyName: event.target.value, workspaceName: event.target.value })} /></div><div className="input-shell"><label className="input-label">Billing email</label><input className="input-control" type="email" value={createForm.billingEmail} onChange={(event) => updateCreateForm({ billingEmail: event.target.value })} placeholder={session?.user?.email ?? "admin@company.com"} /></div><div className="input-shell"><label className="input-label">Timezone</label><input className="input-control" value={createForm.timezone} onChange={(event) => updateCreateForm({ timezone: event.target.value })} /></div><div className="input-shell md:col-span-2"><label className="input-label">Address</label><textarea className="input-control min-h-24" value={createForm.address} onChange={(event) => updateCreateForm({ address: event.target.value })} /></div></div> : null}
            {createStep === 1 ? <div className="space-y-4"><div className="grid gap-4 md:grid-cols-3"><div className="input-shell"><label className="input-label">Office start</label><input className="input-control" type="time" value={createForm.officeStartTime} onChange={(event) => updateCreateForm({ officeStartTime: event.target.value })} /></div><div className="input-shell"><label className="input-label">Office end</label><input className="input-control" type="time" value={createForm.officeEndTime} onChange={(event) => updateCreateForm({ officeEndTime: event.target.value })} /></div><div className="input-shell"><label className="input-label">Late threshold</label><input className="input-control" type="number" value={createForm.lateThresholdMinutes} onChange={(event) => updateCreateForm({ lateThresholdMinutes: event.target.value })} /></div></div><div className="flex flex-wrap gap-2">{dayOptions.map((day) => <button key={day.value} type="button" onClick={() => toggleWeekendDay(day.value)} className={`rounded-full border px-4 py-2 text-sm font-semibold ${createForm.weekendDays.includes(day.value) ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600"}`}>{day.label}</button>)}</div></div> : null}
            {createStep === 2 ? <div className="space-y-4"><label className="flex items-center justify-between rounded-2xl bg-white/70 px-4 py-3 text-sm font-semibold text-slate-700">Allow remote work<input type="checkbox" checked={createForm.remoteWorkAllowed} onChange={(event) => updateCreateForm({ remoteWorkAllowed: event.target.checked })} /></label>{createForm.remoteWorkAllowed ? <div className="input-shell"><label className="input-label">Remote days per week</label><input className="input-control" type="number" value={createForm.remoteDaysPerWeek} onChange={(event) => updateCreateForm({ remoteDaysPerWeek: event.target.value })} /></div> : null}<label className="flex items-center justify-between rounded-2xl bg-white/70 px-4 py-3 text-sm font-semibold text-slate-700">Require approval for employee remote<input type="checkbox" checked={createForm.requireManagerApproval} onChange={(event) => updateCreateForm({ requireManagerApproval: event.target.checked })} /></label></div> : null}
            {createStep === 3 ? <div className="space-y-4"><label className="flex items-center justify-between rounded-2xl bg-white/70 px-4 py-3 text-sm font-semibold text-slate-700">Paid leave enabled<input type="checkbox" checked={createForm.paidLeaveEnabled} onChange={(event) => updateCreateForm({ paidLeaveEnabled: event.target.checked })} /></label>{createForm.paidLeaveEnabled ? <div className="grid gap-4 md:grid-cols-2"><div className="input-shell"><label className="input-label">Sick leaves / year</label><input className="input-control" type="number" value={createForm.paidSickLeavesPerYear} onChange={(event) => updateCreateForm({ paidSickLeavesPerYear: event.target.value })} /></div><div className="input-shell"><label className="input-label">Casual leaves / year</label><input className="input-control" type="number" value={createForm.paidCasualLeavesPerYear} onChange={(event) => updateCreateForm({ paidCasualLeavesPerYear: event.target.value })} /></div></div> : null}</div> : null}
            {createStep === 4 ? <div className="rounded-3xl border border-slate-200 bg-white/70 p-5 text-sm text-slate-600"><p className="font-semibold text-slate-900">Review & Create</p><p className="mt-2">Company: {createForm.companyName || "Not set"}</p><p>Address: {createForm.address || "Not set"}</p><p>Timezone: {createForm.timezone || "Not set"}</p><p>Office hours: {createForm.officeStartTime} - {createForm.officeEndTime}</p><p>Remote: {createForm.remoteWorkAllowed ? "Allowed" : "Disabled"}</p><p>Paid leave: {createForm.paidLeaveEnabled ? "Enabled" : "Disabled"}</p></div> : null}

            <div className="flex justify-between gap-3">
              <button className="cta-secondary" onClick={() => setCreateStep((step) => Math.max(0, step - 1))} disabled={createStep === 0}>Back</button>
              {createStep < steps.length - 1 ? <button className="cta-primary" onClick={() => setCreateStep((step) => Math.min(steps.length - 1, step + 1))}>Next</button> : <button className="cta-primary" onClick={submitCreate} disabled={loading}><Building2 className="h-4 w-4" /> {loading ? "Creating..." : "Create organization"}</button>}
            </div>
          </div>
        </SectionCard>
      ) : null}

      {error ? <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700"><ShieldAlert className="mr-2 inline h-4 w-4" />{error}</div> : null}
      {message ? <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">{message}</div> : null}

      {mode !== "choose" && !blockedState ? <EmptyState title="Need to switch?" description="Go back to choose a different onboarding path." action={<button className="cta-secondary" onClick={() => { setMode("choose"); setPreview(null); }}>Back to choices</button>} /> : null}
    </div>
  );
}
