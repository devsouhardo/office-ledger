"use client";

import { useState } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Building2, CalendarDays, KeyRound, MapPinned, Plane, ShieldCheck } from "lucide-react";
import { PageHeader, SectionCard } from "@/components/app/ui";
import { getDashboardPathForRole } from "@/lib/navigation";
import { useWorkspaceStore } from "@/lib/workspace-store";

type WeekendDay = 0 | 1 | 2 | 3 | 4 | 5 | 6;

const dayOptions: Array<{ value: WeekendDay; label: string }> = [
  { value: 0, label: "Sun" },
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
];

type WorkspaceSessionPayload = {
  id: string;
  organizationId: string;
  membershipId?: string | null;
  role?: "manager" | "employee" | null;
  name: string;
  address: string;
  timezone: string;
  inviteCode: string;
  capacity?: number | null;
};

export default function SetupOfficePage() {
  const { data: session, status, update } = useSession();
  const { snapshot, setSnapshot } = useWorkspaceStore();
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
    paidLeaveEnabled: false,
    paidSickLeavesPerYear: "10",
    paidCasualLeavesPerYear: "10",
    capacity: "",
  });
  const [joinForm, setJoinForm] = useState({
    inviteCode: "",
    department: "",
    designation: "",
    joiningDate: "",
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [joinMessage, setJoinMessage] = useState("");
  const router = useRouter();

  const effectiveRole = session?.user?.effectiveRole ?? session?.user?.role;
  const intendedRole = session?.user?.intendedRole ?? session?.user?.role;
  const isManager = effectiveRole === "manager" || intendedRole === "manager";
  const currentUserId = session?.user?.id;

  const updateCreateForm = (patch: Partial<typeof createForm>) => {
    setError("");
    setCreateForm((current) => ({ ...current, ...patch }));
  };

  const toggleWeekendDay = (day: WeekendDay) => {
    setCreateForm((current) => {
      const exists = current.weekendDays.includes(day);
      return {
        ...current,
        weekendDays: exists
          ? current.weekendDays.filter((entry) => entry !== day)
          : [...current.weekendDays, day].sort((left, right) => left - right),
      };
    });
  };

  const syncWorkspaceToClient = async (workspace: WorkspaceSessionPayload) => {
    setSnapshot((current) => ({
      ...current,
      office: {
        ...current.office,
        name: workspace.name,
        address: workspace.address,
        region: workspace.address,
        timezone: workspace.timezone,
        inviteCode: workspace.inviteCode,
        capacity: workspace.capacity ?? 0,
        onboardingComplete: true,
      },
      joinedUserIds: currentUserId ? Array.from(new Set([...current.joinedUserIds, currentUserId])) : current.joinedUserIds,
    }));

    await update?.({
      organizationId: workspace.organizationId,
      locationId: workspace.id,
      activeMembershipId: workspace.membershipId,
      role: workspace.role ?? effectiveRole,
      effectiveRole: workspace.role ?? effectiveRole,
    });
  };

  const handleCreate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setJoinMessage("");
    setLoading(true);

    const companyName = createForm.companyName.trim();
    const workspaceName = createForm.workspaceName.trim() || companyName;
    const address = createForm.address.trim();

    if (companyName.length < 3 || workspaceName.length < 3) {
      setError("Company and workspace name must be at least 3 characters.");
      setLoading(false);
      return;
    }
    if (address.length < 8) {
      setError("Workspace address must be at least 8 characters.");
      setLoading(false);
      return;
    }
    if (!createForm.weekendDays.length) {
      setError("Select at least one weekend day.");
      setLoading(false);
      return;
    }

    try {
      const response = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName,
          billingEmail: createForm.billingEmail || session?.user?.email,
          workspaceName,
          address,
          timezone: createForm.timezone,
          officeStartTime: createForm.officeStartTime,
          officeEndTime: createForm.officeEndTime,
          weekendDays: createForm.weekendDays,
          lateThresholdMinutes: Number(createForm.lateThresholdMinutes),
          remoteWorkAllowed: createForm.remoteWorkAllowed,
          remoteDaysPerWeek: createForm.remoteWorkAllowed ? Number(createForm.remoteDaysPerWeek) : 0,
          requireManagerApproval: createForm.requireManagerApproval,
          paidLeaveEnabled: createForm.paidLeaveEnabled,
          paidSickLeavesPerYear: createForm.paidLeaveEnabled ? Number(createForm.paidSickLeavesPerYear) : 0,
          paidCasualLeavesPerYear: createForm.paidLeaveEnabled ? Number(createForm.paidCasualLeavesPerYear) : 0,
          capacity: createForm.capacity ? Number(createForm.capacity) : undefined,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Failed to create workspace.");
        setLoading(false);
        return;
      }

      await syncWorkspaceToClient({ ...data.workspace, role: "manager" });
      router.push(getDashboardPathForRole("manager"));
      router.refresh();
    } catch {
      setError("Failed to create workspace.");
    } finally {
      setLoading(false);
    }
  };

  const handleJoin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setJoinMessage("");
    setLoading(true);

    const normalizedCode = joinForm.inviteCode.trim().toUpperCase();
    const normalizedDepartment = joinForm.department.trim();
    const normalizedDesignation = joinForm.designation.trim();
    const normalizedJoiningDate = joinForm.joiningDate.trim();
    if (normalizedCode.length !== 6) {
      setError("Invite code must be exactly 6 characters.");
      setLoading(false);
      return;
    }
    if (!normalizedDepartment || !normalizedDesignation || !normalizedJoiningDate) {
      setError("Department, designation, and joining date are required.");
      setLoading(false);
      return;
    }

    try {
      const response = await fetch("/api/workspaces/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          inviteCode: normalizedCode,
          department: normalizedDepartment,
          designation: normalizedDesignation,
          joiningDate: normalizedJoiningDate,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Failed to join workspace.");
        setLoading(false);
        return;
      }

      const workspace = data.workspace;
      await syncWorkspaceToClient(workspace);
      setJoinMessage(`Joined ${workspace.name}. Redirecting to your dashboard...`);
      router.push(getDashboardPathForRole(workspace.role ?? "employee"));
      router.refresh();
    } catch {
      setError("Failed to join workspace.");
    } finally {
      setLoading(false);
    }
  };

  if (status === "loading") {
    return <div className="p-8 text-center text-slate-500">Loading workspace setup...</div>;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <PageHeader
        eyebrow="Company onboarding"
        title={`Welcome, ${session?.user?.name ?? "team"}`}
        description={
          isManager
            ? "Create the company, workspace, schedule, remote policy, and leave policy before the dashboard opens."
            : "Join your company using the invite code shared by your manager. Employment details are added here, not during signup."
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        {isManager ? (
          <SectionCard title="Create company" description="Company-specific rules are stored with the workspace, not with your personal account.">
            <form onSubmit={handleCreate} className="space-y-6">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="input-shell">
                  <label className="input-label">Company name</label>
                  <input required className="input-control" value={createForm.companyName} onChange={(event) => updateCreateForm({ companyName: event.target.value })} placeholder="Acme Operations Ltd." />
                </div>
                <div className="input-shell">
                  <label className="input-label">Billing email</label>
                  <input required className="input-control" type="email" value={createForm.billingEmail} onChange={(event) => updateCreateForm({ billingEmail: event.target.value })} placeholder={session?.user?.email ?? "admin@company.com"} />
                </div>
                <div className="input-shell">
                  <label className="input-label">Workspace name</label>
                  <input required className="input-control" value={createForm.workspaceName} onChange={(event) => updateCreateForm({ workspaceName: event.target.value })} placeholder="Dhaka HQ" />
                </div>
                <div className="input-shell">
                  <label className="input-label">Timezone</label>
                  <input required className="input-control" value={createForm.timezone} onChange={(event) => updateCreateForm({ timezone: event.target.value })} placeholder="Asia/Dhaka" />
                </div>
              </div>

              <div className="input-shell">
                <label className="input-label">Workspace address</label>
                <textarea required className="input-control min-h-24 resize-y" value={createForm.address} onChange={(event) => updateCreateForm({ address: event.target.value })} placeholder="House 14, Road 7, Banani, Dhaka" />
              </div>

              <div className="surface-muted space-y-4 p-4">
                <div className="flex items-center gap-2 font-semibold text-slate-950"><CalendarDays className="h-4 w-4" /> Schedule</div>
                <div className="grid gap-4 md:grid-cols-3">
                  <div className="input-shell bg-white/70">
                    <label className="input-label">Office start</label>
                    <input className="input-control" type="time" value={createForm.officeStartTime} onChange={(event) => updateCreateForm({ officeStartTime: event.target.value })} />
                  </div>
                  <div className="input-shell bg-white/70">
                    <label className="input-label">Office end</label>
                    <input className="input-control" type="time" value={createForm.officeEndTime} onChange={(event) => updateCreateForm({ officeEndTime: event.target.value })} />
                  </div>
                  <div className="input-shell bg-white/70">
                    <label className="input-label">Late threshold minutes</label>
                    <input className="input-control" type="number" min={0} value={createForm.lateThresholdMinutes} onChange={(event) => updateCreateForm({ lateThresholdMinutes: event.target.value })} />
                  </div>
                </div>
                <div className="space-y-2">
                  <p className="input-label">Weekend days</p>
                  <div className="flex flex-wrap gap-2">
                    {dayOptions.map((day) => {
                      const active = createForm.weekendDays.includes(day.value);
                      return (
                        <button
                          key={day.value}
                          type="button"
                          onClick={() => toggleWeekendDay(day.value)}
                          className={`rounded-full border px-4 py-2 text-sm font-semibold transition-all ${active ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300"}`}
                        >
                          {day.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="surface-muted space-y-4 p-4">
                  <div className="flex items-center gap-2 font-semibold text-slate-950"><Plane className="h-4 w-4" /> Remote policy</div>
                  <label className="flex items-center justify-between rounded-2xl bg-white/70 px-4 py-3 text-sm font-semibold text-slate-700">
                    Allow remote work
                    <input type="checkbox" checked={createForm.remoteWorkAllowed} onChange={(event) => updateCreateForm({ remoteWorkAllowed: event.target.checked })} />
                  </label>
                  {createForm.remoteWorkAllowed ? (
                    <div className="input-shell bg-white/70">
                      <label className="input-label">Remote days per week</label>
                      <input className="input-control" type="number" min={0} value={createForm.remoteDaysPerWeek} onChange={(event) => updateCreateForm({ remoteDaysPerWeek: event.target.value })} />
                    </div>
                  ) : null}
                  <label className="flex items-center justify-between rounded-2xl bg-white/70 px-4 py-3 text-sm font-semibold text-slate-700">
                    Approval for late/remote
                    <input type="checkbox" checked={createForm.requireManagerApproval} onChange={(event) => updateCreateForm({ requireManagerApproval: event.target.checked })} />
                  </label>
                </div>

                <div className="surface-muted space-y-4 p-4">
                  <div className="flex items-center gap-2 font-semibold text-slate-950"><ShieldCheck className="h-4 w-4" /> Leave policy</div>
                  <label className="flex items-center justify-between rounded-2xl bg-white/70 px-4 py-3 text-sm font-semibold text-slate-700">
                    Paid leave allowed
                    <input type="checkbox" checked={createForm.paidLeaveEnabled} onChange={(event) => updateCreateForm({ paidLeaveEnabled: event.target.checked })} />
                  </label>
                  {createForm.paidLeaveEnabled ? (
                    <div className="grid gap-3 md:grid-cols-2">
                      <div className="input-shell bg-white/70">
                        <label className="input-label">Paid sick leaves / year</label>
                        <input className="input-control" type="number" min={0} value={createForm.paidSickLeavesPerYear} onChange={(event) => updateCreateForm({ paidSickLeavesPerYear: event.target.value })} />
                      </div>
                      <div className="input-shell bg-white/70">
                        <label className="input-label">Paid casual leaves / year</label>
                        <input className="input-control" type="number" min={0} value={createForm.paidCasualLeavesPerYear} onChange={(event) => updateCreateForm({ paidCasualLeavesPerYear: event.target.value })} />
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>

              <button disabled={loading} className="cta-primary w-full">
                <Building2 className="h-4 w-4" />
                {loading ? "Creating company..." : "Create company and open dashboard"}
              </button>
            </form>
          </SectionCard>
        ) : null}

        {!isManager ? (
        <SectionCard title="Join existing company" description="Employee ID is intentionally not asked here. A manager assigns it later.">
          <form onSubmit={handleJoin} className="space-y-4">
            <div className="input-shell">
              <label className="input-label">Invite code</label>
              <input
                required
                className="input-control text-center text-lg font-semibold tracking-[0.35em] uppercase"
                value={joinForm.inviteCode}
                onChange={(event) => setJoinForm((current) => ({ ...current, inviteCode: event.target.value.toUpperCase() }))}
                maxLength={6}
                placeholder="ABC123"
              />
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="input-shell">
                <label className="input-label">Department</label>
                <input required className="input-control" value={joinForm.department} onChange={(event) => setJoinForm((current) => ({ ...current, department: event.target.value }))} placeholder="Operations" />
              </div>
              <div className="input-shell">
                <label className="input-label">Designation</label>
                <input required className="input-control" value={joinForm.designation} onChange={(event) => setJoinForm((current) => ({ ...current, designation: event.target.value }))} placeholder="Accounts Executive" />
              </div>
            </div>
            <div className="input-shell">
              <label className="input-label">Joining date</label>
              <input required className="input-control" type="date" value={joinForm.joiningDate} onChange={(event) => setJoinForm((current) => ({ ...current, joiningDate: event.target.value }))} />
            </div>
            <button disabled={loading} className="cta-primary w-full">
              <KeyRound className="h-4 w-4" />
              {loading ? "Verifying..." : "Join company"}
            </button>
            {joinMessage ? <p className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">{joinMessage}</p> : null}
            {error ? <p className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">{error}</p> : null}
          </form>
        </SectionCard>
        ) : null}
      </div>

      <SectionCard title="Workspace profile" description="This card updates after a company is created or joined.">
        <div className="grid gap-4 md:grid-cols-3">
          <div className="surface-muted p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">Workspace</p>
            <p className="mt-2 font-semibold text-slate-950">{snapshot.office.name || "Not created yet"}</p>
          </div>
          <div className="surface-muted p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">Address</p>
            <p className="mt-2 flex items-center gap-2 font-semibold text-slate-950">
              <MapPinned className="h-4 w-4" />
              {snapshot.office.address || "Not added yet"}
            </p>
          </div>
          <div className="surface-muted p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-slate-500">Status</p>
            <p className="mt-2 font-semibold text-slate-950">{snapshot.office.onboardingComplete ? "Ready" : "Pending setup"}</p>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
