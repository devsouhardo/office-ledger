"use client";

import { Building2, CheckCircle2, KeyRound, RefreshCw, ShieldAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  EmptyState,
  PageContainer,
  PageHeader,
  PageLoadingSkeleton,
  SectionCard,
  StatusBadge,
} from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { getDashboardPathForRole } from "@/lib/navigation";
import { useAppSession as useSession } from "@/lib/use-app-session";
import { cn } from "@/lib/utils";
import { updateWorkspaceSnapshot } from "@/lib/workspace-store";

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

const bloodGroupOptions = ["", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

const timeZoneOptions = Intl.supportedValuesOf("timeZone");

export default function SetupOfficePage() {
  const { data: session, status, update } = useSession();
  const setSnapshot = updateWorkspaceSnapshot;
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("choose");
  const [state, setState] = useState<MembershipState | null>(null);
  const [loadingState, setLoadingState] = useState(true);
  const [stateLoadError, setStateLoadError] = useState(false);
  const [stateRetryKey, setStateRetryKey] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState<null | {
    organizationName: string;
    workspaceName: string;
  }>(null);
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
  });
  const [joinForm, setJoinForm] = useState({
    inviteCode: "",
    employeeId: "",
    department: "",
    designation: "",
    address: "",
    bloodGroup: "",
    joiningDate: "",
  });

  const activeMembership = state?.membership?.status === "active" ? state.membership : null;
  const pendingMembership = state?.membership?.status === "pending" ? state.membership : null;
  const rejectedMembership = state?.membership?.status === "rejected" ? state.membership : null;
  const deactivatedMembership =
    state?.membership?.status === "deactivated" ? state.membership : null;
  const steps = useMemo(() => ["Company", "Attendance", "Remote", "Leave", "Review"], []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (status !== "authenticated") return;
      setLoadingState(true);
      setStateLoadError(false);
      try {
        const response = await fetch("/api/memberships/current", { cache: "no-store" });
        if (!response.ok) throw new Error("Failed to load workspace status");
        const data = await response.json();
        if (!cancelled) setState(data);
      } catch {
        if (!cancelled) setStateLoadError(true);
      } finally {
        if (!cancelled) setLoadingState(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [status, stateRetryKey]);

  useEffect(() => {
    if (!activeMembership) return;
    if (session?.user?.isSupermanager && activeMembership.role === "manager") {
      router.replace("/billing?required=1");
      return;
    }
    router.replace(getDashboardPathForRole(activeMembership.role, true));
  }, [activeMembership, router, session?.user?.isSupermanager]);

  // Prefill billing email with the signed-in account so it is a real value, not just a placeholder the user overlooks.
  useEffect(() => {
    const email = session?.user?.email;
    if (email) setCreateForm((c) => (c.billingEmail ? c : { ...c, billingEmail: email }));
  }, [session?.user?.email]);

  const updateCreateForm = (patch: Partial<typeof createForm>) => {
    setError("");
    setCreateForm((c) => ({ ...c, ...patch }));
  };

  // The Company step holds every server-required field; validate it before advancing or creating.
  const companyStepError = () => {
    if (!createForm.companyName.trim()) return "Company name is required.";
    if (!createForm.billingEmail.trim()) return "Billing email is required.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(createForm.billingEmail.trim()))
      return "Enter a valid billing email address.";
    if (!createForm.address.trim()) return "Office address is required.";
    return "";
  };
  const toggleWeekendDay = (day: WeekendDay) => {
    setCreateForm((c) => {
      const exists = c.weekendDays.includes(day);
      return {
        ...c,
        weekendDays: exists
          ? c.weekendDays.filter((e) => e !== day)
          : [...c.weekendDays, day].sort((a, b) => a - b),
      };
    });
  };

  const syncWorkspaceToClient = async (workspace: {
    id: string;
    name: string;
    address?: string;
    timezone?: string;
    inviteCode?: string;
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
        onboardingComplete: true,
      },
      joinedUserIds: session?.user?.appUserId
        ? Array.from(new Set([...current.joinedUserIds, session.user.appUserId]))
        : current.joinedUserIds,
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
          organization: {
            id: data.workspace.organizationId,
            name: preview?.organizationName ?? "Organization",
          },
          location: {
            id: data.workspace.id,
            name: data.workspace.name,
            address: data.workspace.address,
          },
        });
        setMessage(data.message || "Your join request is waiting for manager approval.");
      }
    } catch {
      setError("Failed to send join request.");
    } finally {
      setLoading(false);
    }
  };

  const numericStepError = () => {
    const lateThreshold = Number(createForm.lateThresholdMinutes);
    if (!Number.isFinite(lateThreshold) || lateThreshold < 0)
      return { step: 1, message: "Enter a late threshold of 0 minutes or more." };
    if (createForm.remoteWorkAllowed) {
      const remoteDays = Number(createForm.remoteDaysPerWeek);
      if (!Number.isFinite(remoteDays) || remoteDays < 0)
        return { step: 2, message: "Enter a remote days per week value of 0 or more." };
    }
    if (createForm.paidLeaveEnabled) {
      const sickLeaves = Number(createForm.paidSickLeavesPerYear);
      if (!Number.isFinite(sickLeaves) || sickLeaves < 0)
        return { step: 3, message: "Enter a sick leaves per year value of 0 or more." };
      const casualLeaves = Number(createForm.paidCasualLeavesPerYear);
      if (!Number.isFinite(casualLeaves) || casualLeaves < 0)
        return { step: 3, message: "Enter a casual leaves per year value of 0 or more." };
    }
    return null;
  };

  const submitCreate = async () => {
    const stepError = companyStepError();
    if (stepError) {
      setError(stepError);
      setCreateStep(0);
      return;
    }
    const numError = numericStepError();
    if (numError) {
      setError(numError.message);
      setCreateStep(numError.step);
      return;
    }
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
          remoteDaysPerWeek: createForm.remoteWorkAllowed
            ? Number(createForm.remoteDaysPerWeek)
            : 0,
          paidSickLeavesPerYear: createForm.paidLeaveEnabled
            ? Number(createForm.paidSickLeavesPerYear)
            : 0,
          paidCasualLeavesPerYear: createForm.paidLeaveEnabled
            ? Number(createForm.paidCasualLeavesPerYear)
            : 0,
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
          organization: {
            id: data.workspace.organizationId,
            name: data.workspace.companyName ?? createForm.companyName,
          },
          location: {
            id: data.workspace.id,
            name: data.workspace.name,
            address: data.workspace.address,
            inviteCode: data.workspace.inviteCode,
          },
        });
        router.replace("/billing?required=1");
      }
    } catch {
      setError("Failed to create organization.");
    } finally {
      setLoading(false);
    }
  };

  if (status === "loading" || loadingState) return <PageLoadingSkeleton rows={6} />;

  if (stateLoadError) {
    return (
      <PageContainer>
        <EmptyState
          title="Could not check workspace status"
          description="We couldn't confirm your workspace access. Please retry before continuing."
          action={
            <Button onClick={() => setStateRetryKey((key) => key + 1)}>
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </Button>
          }
        />
      </PageContainer>
    );
  }

  const blockedState = pendingMembership || rejectedMembership || deactivatedMembership;

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Workspace onboarding"
        title={`Welcome, ${session?.user?.name ?? "team"}`}
        description="Start with a personal account. Then request access to an existing organization or create a new one."
      />

      {blockedState && (
        <SectionCard
          title={
            pendingMembership
              ? "Waiting for approval"
              : rejectedMembership
                ? "Request not approved"
                : "Access deactivated"
          }
        >
          <div className="space-y-4">
            <StatusBadge
              tone={pendingMembership ? "warning" : "danger"}
              label={
                pendingMembership ? "Pending" : rejectedMembership ? "Rejected" : "Deactivated"
              }
            />
            <p className="max-w-2xl text-sm leading-6 text-[var(--color-muted-foreground)]">
              {pendingMembership
                ? "Your join request is waiting for manager approval. You cannot access dashboard modules until approved."
                : rejectedMembership
                  ? "Your previous join request was not approved. You can try another invite code or create your own organization."
                  : "Your access to this organization has been deactivated. Contact management if this is a mistake."}
            </p>
            {(state?.organization || state?.location) && (
              <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/30 p-4 text-sm space-y-1">
                <p>
                  <span className="font-semibold text-[var(--color-foreground)]">
                    Organization:
                  </span>{" "}
                  <span className="text-[var(--color-muted-foreground)]">
                    {state.organization?.name ?? "Unknown"}
                  </span>
                </p>
                <p>
                  <span className="font-semibold text-[var(--color-foreground)]">Workspace:</span>{" "}
                  <span className="text-[var(--color-muted-foreground)]">
                    {state.location?.name ?? "Unknown"}
                  </span>
                </p>
              </div>
            )}
            {!pendingMembership ? (
              <div className="flex flex-wrap gap-3">
                <Button
                  onClick={() => {
                    setMode("join");
                    setState({ membership: null, organization: null, location: null });
                  }}
                >
                  Try another invite code
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setMode("create");
                    setState({ membership: null, organization: null, location: null });
                  }}
                >
                  Create organization
                </Button>
              </div>
            ) : (
              <Button variant="outline" onClick={() => window.location.reload()}>
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh status
              </Button>
            )}
          </div>
        </SectionCard>
      )}

      {!blockedState && mode === "choose" && (
        <div className="grid gap-4 md:grid-cols-2">
          <SectionCard
            title="Join organization"
            description="Use the invite code shared by your manager. Access still requires approval."
          >
            <Button onClick={() => setMode("join")}>
              <KeyRound className="h-4 w-4" />
              Join with code
            </Button>
          </SectionCard>
          <SectionCard
            title="Create organization"
            description="Set up a new company workspace. You become the organization owner."
          >
            <Button onClick={() => setMode("create")}>
              <Building2 className="h-4 w-4" />
              Create organization
            </Button>
          </SectionCard>
        </div>
      )}

      {!blockedState && mode === "join" && (
        <SectionCard
          title="Request to join"
          description="Preview the organization before creating a pending join request."
        >
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="invite-code">Invite code</Label>
              <Input
                id="invite-code"
                className="text-center text-lg font-mono font-semibold tracking-[0.3em] uppercase"
                value={joinForm.inviteCode}
                maxLength={6}
                onChange={(e) => {
                  setPreview(null);
                  setJoinForm((c) => ({ ...c, inviteCode: e.target.value.toUpperCase() }));
                }}
                placeholder="ABC123"
              />
            </div>
            {!preview && (
              <Button disabled={loading} onClick={previewInvite}>
                {loading ? "Checking..." : "Preview organization"}
              </Button>
            )}
            {preview && (
              <div className="rounded-lg border border-[var(--color-success-border)] bg-[var(--color-success-muted)] p-5 space-y-4">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 text-[var(--color-success-text)]" />
                  <div>
                    <p className="font-semibold text-[var(--color-foreground)]">
                      {preview.organizationName}
                    </p>
                    <p className="text-sm text-[var(--color-muted-foreground)]">
                      Workspace: {preview.workspaceName}
                    </p>
                  </div>
                </div>
                <div className="grid gap-3 md:grid-cols-3">
                  {[
                    {
                      id: "empId",
                      label: "Employee ID",
                      val: joinForm.employeeId,
                      placeholder: "EMP123",
                      key: "employeeId" as const,
                    },
                    {
                      id: "dept",
                      label: "Department",
                      val: joinForm.department,
                      placeholder: "Human Resource",
                      key: "department" as const,
                    },
                    {
                      id: "desig",
                      label: "Designation",
                      val: joinForm.designation,
                      placeholder: "Accounts Executive",
                      key: "designation" as const,
                    },
                  ].map((f) => (
                    <div key={f.id} className="space-y-1.5">
                      <Label htmlFor={f.id}>{f.label}</Label>
                      <Input
                        id={f.id}
                        value={f.val}
                        placeholder={f.placeholder}
                        onChange={(e) => setJoinForm((c) => ({ ...c, [f.key]: e.target.value }))}
                      />
                    </div>
                  ))}
                </div>
                <div className="grid gap-3 md:grid-cols-[1fr_220px]">
                  <div className="space-y-1.5">
                    <Label htmlFor="address">Address (optional)</Label>
                    <Textarea
                      id="address"
                      value={joinForm.address}
                      placeholder="House, road, area, city"
                      onChange={(e) => setJoinForm((c) => ({ ...c, address: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="blood-group">Blood group (optional)</Label>
                    <select
                      id="blood-group"
                      value={joinForm.bloodGroup}
                      onChange={(e) => setJoinForm((c) => ({ ...c, bloodGroup: e.target.value }))}
                      className="h-10 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-card)] px-3 text-sm text-[var(--color-foreground)] shadow-sm outline-none focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/20"
                    >
                      {bloodGroupOptions.map((group) => (
                        <option key={group || "empty"} value={group}>
                          {group || "Select blood group"}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <p className="text-xs text-[var(--color-muted-foreground)]">
                  Write full department names, not abbreviations. Correct: Human Resource, not HR.
                </p>
                <div className="space-y-1.5">
                  <Label htmlFor="joining-date">Joining date (optional)</Label>
                  <Input
                    id="joining-date"
                    type="date"
                    value={joinForm.joiningDate}
                    onChange={(e) => setJoinForm((c) => ({ ...c, joiningDate: e.target.value }))}
                  />
                </div>
                <Button disabled={loading} onClick={submitJoin}>
                  {loading ? "Sending request..." : "Request to join"}
                </Button>
              </div>
            )}
          </div>
        </SectionCard>
      )}

      {!blockedState && mode === "create" && (
        <SectionCard
          title="Create organization"
          description="Complete each step, then review before creating."
        >
          <div className="mb-6 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">
                Step {createStep + 1} of {steps.length}
              </p>
              <p className="text-sm font-semibold text-[var(--color-foreground)]">
                {steps[createStep]}
              </p>
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {steps.map((step, index) => (
                <button
                  key={step}
                  type="button"
                  onClick={() => setCreateStep(index)}
                  className={cn(
                    "rounded-lg border py-2 text-center text-[10px] font-semibold uppercase tracking-wider transition",
                    index === createStep
                      ? "border-[var(--color-primary)]/40 bg-[var(--color-primary)]/10 text-[var(--color-primary-text)]"
                      : index < createStep
                        ? "border-[var(--color-success-border)] bg-[var(--color-success-muted)] text-[var(--color-success-text)]"
                        : "border-[var(--color-border)] bg-[var(--color-muted)]/30 text-[var(--color-muted-foreground)]",
                  )}
                  aria-current={index === createStep ? "step" : undefined}
                >
                  {step}
                </button>
              ))}
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-[var(--color-border)]">
              <div
                className="h-full rounded-full bg-[var(--color-primary)] transition-all"
                style={{ width: `${((createStep + 1) / steps.length) * 100}%` }}
              />
            </div>
          </div>

          <div className="space-y-4">
            {createStep === 0 && (
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="c-name">Company name</Label>
                  <Input
                    id="c-name"
                    value={createForm.companyName}
                    onChange={(e) =>
                      updateCreateForm({
                        companyName: e.target.value,
                        workspaceName: e.target.value,
                      })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="c-email">Billing email</Label>
                  <Input
                    id="c-email"
                    type="email"
                    value={createForm.billingEmail}
                    onChange={(e) => updateCreateForm({ billingEmail: e.target.value })}
                    placeholder={session?.user?.email ?? "admin@company.com"}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="c-tz">Timezone</Label>
                  <select
                    id="c-tz"
                    value={createForm.timezone}
                    onChange={(e) => updateCreateForm({ timezone: e.target.value })}
                    className="h-10 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-card)] px-3 text-sm text-[var(--color-foreground)] shadow-sm outline-none focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/20"
                  >
                    {timeZoneOptions.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5 md:col-span-2">
                  <Label htmlFor="c-addr">Address</Label>
                  <Textarea
                    id="c-addr"
                    value={createForm.address}
                    onChange={(e) => updateCreateForm({ address: e.target.value })}
                    className="min-h-[4.5rem]"
                  />
                </div>
              </div>
            )}
            {createStep === 1 && (
              <div className="space-y-4">
                <div className="grid gap-4 md:grid-cols-3">
                  {[
                    {
                      id: "att-start",
                      label: "Office start",
                      type: "time",
                      val: createForm.officeStartTime,
                      key: "officeStartTime" as const,
                    },
                    {
                      id: "att-end",
                      label: "Office end",
                      type: "time",
                      val: createForm.officeEndTime,
                      key: "officeEndTime" as const,
                    },
                    {
                      id: "late-thresh",
                      label: "Late threshold (min)",
                      type: "number",
                      val: createForm.lateThresholdMinutes,
                      key: "lateThresholdMinutes" as const,
                    },
                  ].map((f) => (
                    <div key={f.id} className="space-y-1.5">
                      <Label htmlFor={f.id}>{f.label}</Label>
                      <Input
                        id={f.id}
                        type={f.type}
                        min={f.type === "number" ? 0 : undefined}
                        max={f.id === "late-thresh" ? 1440 : undefined}
                        value={f.val}
                        onChange={(e) => updateCreateForm({ [f.key]: e.target.value })}
                      />
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  {dayOptions.map((day) => (
                    <button
                      key={day.value}
                      type="button"
                      onClick={() => toggleWeekendDay(day.value)}
                      className={cn(
                        "rounded-full border px-3.5 py-1.5 text-sm font-medium transition",
                        createForm.weekendDays.includes(day.value)
                          ? "border-[var(--color-primary)]/40 bg-[var(--color-primary)]/10 text-[var(--color-primary-text)]"
                          : "border-[var(--color-border)] text-[var(--color-muted-foreground)] hover:border-[var(--color-primary)]/30",
                      )}
                    >
                      {day.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {createStep === 2 && (
              <div className="space-y-3">
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/30 px-4 py-3">
                  <span className="text-sm font-medium text-[var(--color-foreground)]">
                    Allow remote work
                  </span>
                  <input
                    type="checkbox"
                    checked={createForm.remoteWorkAllowed}
                    onChange={(e) => updateCreateForm({ remoteWorkAllowed: e.target.checked })}
                    className="h-4 w-4"
                  />
                </label>
                {createForm.remoteWorkAllowed && (
                  <div className="space-y-1.5">
                    <Label htmlFor="rem-days">Remote days per week</Label>
                    <Input
                      id="rem-days"
                      type="number"
                      min={0}
                      max={7}
                      value={createForm.remoteDaysPerWeek}
                      onChange={(e) => updateCreateForm({ remoteDaysPerWeek: e.target.value })}
                    />
                  </div>
                )}
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/30 px-4 py-3">
                  <span className="text-sm font-medium text-[var(--color-foreground)]">
                    Require approval for remote check-ins
                  </span>
                  <input
                    type="checkbox"
                    checked={createForm.requireManagerApproval}
                    onChange={(e) => updateCreateForm({ requireManagerApproval: e.target.checked })}
                    className="h-4 w-4"
                  />
                </label>
              </div>
            )}
            {createStep === 3 && (
              <div className="space-y-3">
                <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/30 px-4 py-3">
                  <span className="text-sm font-medium text-[var(--color-foreground)]">
                    Paid leave enabled
                  </span>
                  <input
                    type="checkbox"
                    checked={createForm.paidLeaveEnabled}
                    onChange={(e) => updateCreateForm({ paidLeaveEnabled: e.target.checked })}
                    className="h-4 w-4"
                  />
                </label>
                {createForm.paidLeaveEnabled && (
                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="sick-leaves">Sick leaves / year</Label>
                      <Input
                        id="sick-leaves"
                        type="number"
                        min={0}
                        max={365}
                        value={createForm.paidSickLeavesPerYear}
                        onChange={(e) =>
                          updateCreateForm({ paidSickLeavesPerYear: e.target.value })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="casual-leaves">Casual leaves / year</Label>
                      <Input
                        id="casual-leaves"
                        type="number"
                        min={0}
                        max={365}
                        value={createForm.paidCasualLeavesPerYear}
                        onChange={(e) =>
                          updateCreateForm({ paidCasualLeavesPerYear: e.target.value })
                        }
                      />
                    </div>
                  </div>
                )}
              </div>
            )}
            {createStep === 4 && (
              <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/30 p-5 space-y-2 text-sm">
                <p className="font-semibold text-[var(--color-foreground)]">Review & Create</p>
                {[
                  { label: "Company", value: createForm.companyName || "Not set" },
                  { label: "Address", value: createForm.address || "Not set" },
                  { label: "Timezone", value: createForm.timezone || "Not set" },
                  {
                    label: "Office hours",
                    value: `${createForm.officeStartTime} – ${createForm.officeEndTime}`,
                  },
                  {
                    label: "Remote work",
                    value: createForm.remoteWorkAllowed ? "Allowed" : "Disabled",
                  },
                  {
                    label: "Paid leave",
                    value: createForm.paidLeaveEnabled ? "Enabled" : "Disabled",
                  },
                ].map(({ label, value }) => (
                  <p key={label}>
                    <span className="font-medium text-[var(--color-foreground)]">{label}:</span>{" "}
                    <span className="text-[var(--color-muted-foreground)]">{value}</span>
                  </p>
                ))}
                <div className="mt-4 rounded-lg border border-[var(--color-info-border)] bg-[var(--color-info-surface)] px-4 py-3 text-[var(--color-info-text)]">
                  After creating the workspace, open Settings → Office Network while connected to
                  the physical office WiFi and add the approved office network.
                </div>
              </div>
            )}

            <div className="flex justify-between gap-3 pt-2">
              <Button
                variant="outline"
                onClick={() => setCreateStep((s) => Math.max(0, s - 1))}
                disabled={createStep === 0}
              >
                Back
              </Button>
              {createStep < steps.length - 1 ? (
                <Button
                  onClick={() => {
                    if (createStep === 0) {
                      const err = companyStepError();
                      if (err) {
                        setError(err);
                        return;
                      }
                    }
                    setCreateStep((s) => Math.min(steps.length - 1, s + 1));
                  }}
                >
                  Next
                </Button>
              ) : (
                <Button disabled={loading} onClick={submitCreate}>
                  <Building2 className="h-4 w-4" />
                  {loading ? "Creating..." : "Create organization"}
                </Button>
              )}
            </div>
          </div>
        </SectionCard>
      )}

      {error && (
        <div className="rounded-lg border border-[var(--color-danger-border)] bg-[var(--color-danger-muted)] px-4 py-3 text-sm text-[var(--color-danger-text)]">
          <ShieldAlert className="mr-2 inline h-4 w-4" />
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-lg border border-[var(--color-success-border)] bg-[var(--color-success-muted)] px-4 py-3 text-sm text-[var(--color-success-text)]">
          {message}
        </div>
      )}

      {mode !== "choose" && !blockedState && (
        <EmptyState
          title="Need to switch?"
          description="Go back to choose a different onboarding path."
          action={
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setMode("choose");
                setPreview(null);
              }}
            >
              Back to choices
            </Button>
          }
        />
      )}
    </PageContainer>
  );
}
