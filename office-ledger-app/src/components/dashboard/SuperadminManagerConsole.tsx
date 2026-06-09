"use client";

import { useEffect, useMemo, useState } from "react";
import { Building2, Save, Search, ShieldCheck } from "lucide-react";
import { EmptyState, PageHeader, SectionCard, PageContainer } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface OrganizationOption { _id: string; name: string; billingEmail?: string; }
interface ManagerRecord {
  id: string; name: string; email: string; employeeId: string;
  organizationId: string | null; organizationName: string;
  locationId: string | null; workspaceName: string | null; createdAt: string;
}
interface OfficeRecord {
  id: string; name: string; address: string; timezone: string;
  officeStartTime: string; officeEndTime: string; capacity: number;
  inviteCode: string; isActive: boolean;
  organizationId: string | null; organizationName: string;
  managerId: string | null; managerName: string; managerEmail: string | null;
}
interface ManagerFormState { name: string; email: string; employeeId: string; organizationId: string; }
interface OfficeDraft { name: string; address: string; timezone: string; capacity: number; managerId: string; isActive: boolean; }
interface ProvisionFormState {
  organizationMode: "existing" | "new";
  organizationId: string; organizationName: string; billingEmail: string;
  managerName: string; managerEmail: string; managerEmployeeId: string; managerPassword: string;
  officeName: string; officeAddress: string; officeTimezone: string; officeCapacity: number;
}

const EMPTY_PROVISION_FORM: ProvisionFormState = {
  organizationMode: "existing", organizationId: "", organizationName: "", billingEmail: "",
  managerName: "", managerEmail: "", managerEmployeeId: "", managerPassword: "",
  officeName: "", officeAddress: "", officeTimezone: "Asia/Dhaka", officeCapacity: 0,
};

async function fetchAdminConsoleData() {
  const [managersResponse, organizationsResponse, officesResponse] = await Promise.all([
    fetch("/api/managers", { cache: "no-store" }),
    fetch("/api/organizations", { cache: "no-store" }),
    fetch("/api/locations", { cache: "no-store" }),
  ]);
  const managersData = await managersResponse.json();
  const organizationsData = organizationsResponse.ok ? await organizationsResponse.json() : { organizations: [] };
  const officesData = officesResponse.ok ? await officesResponse.json() : { locations: [] };
  if (!managersResponse.ok) throw new Error(managersData.error || "Failed to load managers.");
  if (!officesResponse.ok) throw new Error(officesData.error || "Failed to load offices.");
  return {
    managers: Array.isArray(managersData.managers) ? (managersData.managers as ManagerRecord[]) : [],
    organizations: Array.isArray(organizationsData.organizations) ? (organizationsData.organizations as OrganizationOption[]) : [],
    offices: Array.isArray(officesData.locations) ? (officesData.locations as OfficeRecord[]) : [],
  };
}

function FieldGroup({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("space-y-1.5", className)}>{children}</div>;
}

export default function SuperadminManagerConsole() {
  const [organizations, setOrganizations] = useState<OrganizationOption[]>([]);
  const [managers, setManagers] = useState<ManagerRecord[]>([]);
  const [offices, setOffices] = useState<OfficeRecord[]>([]);
  const [provisionForm, setProvisionForm] = useState<ProvisionFormState>(EMPTY_PROVISION_FORM);
  const [managerDrafts, setManagerDrafts] = useState<Record<string, ManagerFormState>>({});
  const [officeDrafts, setOfficeDrafts] = useState<Record<string, OfficeDraft>>({});
  const [managerSearch, setManagerSearch] = useState("");
  const [officeSearch, setOfficeSearch] = useState("");
  const [busy, setBusy] = useState(true);
  const [creatingWorkspace, setCreatingWorkspace] = useState(false);
  const [savingManagerId, setSavingManagerId] = useState<string | null>(null);
  const [savingOfficeId, setSavingOfficeId] = useState<string | null>(null);
  const [errorText, setErrorText] = useState("");
  const [successText, setSuccessText] = useState("");

  const applyConsoleData = (data: { managers: ManagerRecord[]; organizations: OrganizationOption[]; offices: OfficeRecord[] }) => {
    setManagers(data.managers);
    setOrganizations(data.organizations);
    setOffices(data.offices);
    setManagerDrafts(Object.fromEntries(
      data.managers.map((m) => [m.id, { name: m.name, email: m.email, employeeId: m.employeeId, organizationId: m.organizationId ?? "" }]),
    ));
    setOfficeDrafts(Object.fromEntries(
      data.offices.map((o) => [o.id, { name: o.name, address: o.address, timezone: o.timezone, capacity: o.capacity, managerId: o.managerId ?? "", isActive: o.isActive }]),
    ));
  };

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        setBusy(true);
        const data = await fetchAdminConsoleData();
        if (!cancelled) { applyConsoleData(data); setErrorText(""); }
      } catch (err) {
        if (!cancelled) setErrorText(err instanceof Error ? err.message : "Failed to load admin console.");
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    setProvisionForm((current) => {
      if (organizations.length === 0) {
        return current.organizationMode === "new" && !current.organizationId ? current : { ...current, organizationMode: "new", organizationId: "" };
      }
      if (current.organizationMode === "existing" && !current.organizationId) {
        return { ...current, organizationId: organizations[0]._id };
      }
      return current;
    });
  }, [organizations]);

  const showMessage = (msg: string) => {
    setSuccessText(msg);
    window.setTimeout(() => setSuccessText(""), 3200);
  };

  const managersWithoutOffice = useMemo(
    () => managers.filter((m) => !m.locationId && m.organizationId),
    [managers],
  );

  const filteredManagers = useMemo(() => {
    const q = managerSearch.trim().toLowerCase();
    return q ? managers.filter((m) => [m.name, m.email, m.employeeId, m.organizationName, m.workspaceName ?? ""].join(" ").toLowerCase().includes(q)) : managers;
  }, [managerSearch, managers]);

  const filteredOffices = useMemo(() => {
    const q = officeSearch.trim().toLowerCase();
    return q ? offices.filter((o) => [o.name, o.address, o.managerName, o.organizationName, o.inviteCode].join(" ").toLowerCase().includes(q)) : offices;
  }, [officeSearch, offices]);

  const handleProvisionWorkspace = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreatingWorkspace(true);
    setErrorText("");
    try {
      const response = await fetch("/api/superadmin/provision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(provisionForm),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed to provision workspace.");
      const refreshedData = await fetchAdminConsoleData();
      applyConsoleData(refreshedData);
      setProvisionForm({ ...EMPTY_PROVISION_FORM, organizationMode: "existing", organizationId: data.organization.id, officeTimezone: provisionForm.officeTimezone });
      showMessage(`Workspace created. Invite code: ${data.location.inviteCode}`);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "Failed to provision workspace.");
    } finally {
      setCreatingWorkspace(false);
    }
  };

  const handleUpdateManager = async (managerId: string) => {
    const draft = managerDrafts[managerId];
    if (!draft) return;
    setSavingManagerId(managerId);
    setErrorText("");
    try {
      const response = await fetch(`/api/managers/${managerId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed to update manager.");
      const orgName = organizations.find((o) => o._id === (data.manager.organizationId ?? ""))?.name ?? "Unassigned";
      setManagers((current) => current.map((m) => m.id === managerId ? { ...m, name: data.manager.name, email: data.manager.email, employeeId: data.manager.employeeId, organizationId: data.manager.organizationId, organizationName: orgName, locationId: data.manager.locationId, workspaceName: data.manager.locationId && m.locationId === data.manager.locationId ? m.workspaceName : null } : m));
      setOffices((current) => current.map((o) => o.managerId === managerId && data.manager.locationId !== o.id ? { ...o, managerId: null, managerName: "Unassigned", managerEmail: null } : o));
      showMessage("Manager updated.");
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "Failed to update manager.");
    } finally {
      setSavingManagerId(null);
    }
  };

  const handleUpdateOffice = async (officeId: string) => {
    const draft = officeDrafts[officeId];
    if (!draft) return;
    setSavingOfficeId(officeId);
    setErrorText("");
    try {
      const response = await fetch(`/api/locations/${officeId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Failed to update office.");
      const manager = managers.find((m) => m.id === data.location.managerId);
      setOffices((current) => current.map((o) => o.id === officeId ? { ...o, name: data.location.name, address: data.location.address, timezone: data.location.timezone, capacity: data.location.capacity, inviteCode: data.location.inviteCode, isActive: data.location.isActive, organizationId: data.location.organizationId, organizationName: manager?.organizationName ?? o.organizationName, managerId: data.location.managerId, managerName: manager?.name ?? o.managerName, managerEmail: manager?.email ?? o.managerEmail } : o));
      setManagers((current) => current.map((m) => { if (m.id === data.location.managerId) return { ...m, locationId: officeId, workspaceName: data.location.name }; if (m.locationId === officeId) return { ...m, locationId: null, workspaceName: null }; return m; }));
      showMessage("Office updated.");
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : "Failed to update office.");
    } finally {
      setSavingOfficeId(null);
    }
  };

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Superadmin"
        title="Managers and offices"
        description="Provision an organization, manager, and office in one pass, then manage current records below."
      />

      {errorText && (
        <div className="rounded-lg border border-[var(--color-danger-border)] bg-[var(--color-danger-muted)] px-4 py-3 text-sm text-[var(--color-danger-text)]">
          {errorText}
        </div>
      )}
      {successText && (
        <div className="rounded-lg border border-[var(--color-success-border)] bg-[var(--color-success-muted)] px-4 py-3 text-sm text-[var(--color-success-text)]">
          {successText}
        </div>
      )}

      <SectionCard
        title="Provision workspace"
        description="Creates a valid setup end-to-end so managers never get stranded without an organization or office."
      >
        <form onSubmit={handleProvisionWorkspace} className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <div className="md:col-span-2 xl:col-span-4 rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/40 p-4">
            <div className="flex items-start gap-3">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--color-primary)] text-[var(--color-primary-foreground)]">
                <ShieldCheck className="h-4 w-4" />
              </span>
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-[var(--color-foreground)]">One action, complete provisioning</p>
                <p className="text-xs text-[var(--color-muted-foreground)]">
                  Choose an existing organization or create a new one, then define the manager and office together.
                </p>
              </div>
            </div>
          </div>

          <div className="md:col-span-2 xl:col-span-4">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">Organization</p>
            <div className="grid gap-3 md:grid-cols-2">
              {(["existing", "new"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={cn(
                    "rounded-lg border px-4 py-3 text-left text-sm transition",
                    provisionForm.organizationMode === mode
                      ? "border-[var(--color-primary)] bg-[var(--color-primary)]/8 text-[var(--color-primary-text)] ring-2 ring-[var(--color-primary)]/20"
                      : "border-[var(--color-border)] hover:bg-[var(--color-accent)]",
                  )}
                  onClick={() => setProvisionForm((c) => ({
                    ...c,
                    organizationMode: mode,
                    organizationId: mode === "existing" ? (c.organizationId || organizations[0]?._id || "") : "",
                  }))}
                  disabled={mode === "existing" && organizations.length === 0}
                >
                  <p className="font-medium">{mode === "existing" ? "Use existing organization" : "Create new organization"}</p>
                  <p className="mt-0.5 text-xs opacity-70">
                    {mode === "existing"
                      ? organizations.length === 0 ? "Create one first." : "Attach to an existing org."
                      : "Provision a brand-new org, manager, and office."}
                  </p>
                </button>
              ))}
            </div>
          </div>

          {provisionForm.organizationMode === "existing" ? (
            <FieldGroup className="md:col-span-2 xl:col-span-4">
              <Label htmlFor="provision-org">Organization</Label>
              <select
                id="provision-org"
                className="flex h-9 w-full rounded-md border border-[var(--color-input)] bg-[var(--color-card)] px-3 py-1 text-base shadow-sm sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]"
                value={provisionForm.organizationId}
                onChange={(e) => setProvisionForm((c) => ({ ...c, organizationId: e.target.value }))}
                required
              >
                <option value="">Select organization</option>
                {organizations.map((org) => <option key={org._id} value={org._id}>{org.name}</option>)}
              </select>
            </FieldGroup>
          ) : (
            <>
              <FieldGroup className="md:col-span-1 xl:col-span-2">
                <Label htmlFor="org-name">Organization name</Label>
                <Input id="org-name" value={provisionForm.organizationName} onChange={(e) => setProvisionForm((c) => ({ ...c, organizationName: e.target.value }))} required />
              </FieldGroup>
              <FieldGroup className="md:col-span-1 xl:col-span-2">
                <Label htmlFor="billing-email">Billing email</Label>
                <Input id="billing-email" type="email" value={provisionForm.billingEmail} onChange={(e) => setProvisionForm((c) => ({ ...c, billingEmail: e.target.value }))} required />
              </FieldGroup>
            </>
          )}

          <div className="md:col-span-2 xl:col-span-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">Manager account</p>
          </div>
          <FieldGroup>
            <Label htmlFor="mgr-name">Manager name</Label>
            <Input id="mgr-name" value={provisionForm.managerName} onChange={(e) => setProvisionForm((c) => ({ ...c, managerName: e.target.value }))} required />
          </FieldGroup>
          <FieldGroup>
            <Label htmlFor="mgr-email">Manager email</Label>
            <Input id="mgr-email" type="email" value={provisionForm.managerEmail} onChange={(e) => setProvisionForm((c) => ({ ...c, managerEmail: e.target.value }))} required />
          </FieldGroup>
          <FieldGroup>
            <Label htmlFor="emp-id">Employee ID</Label>
            <Input id="emp-id" value={provisionForm.managerEmployeeId} onChange={(e) => setProvisionForm((c) => ({ ...c, managerEmployeeId: e.target.value }))} required />
          </FieldGroup>
          <FieldGroup>
            <Label htmlFor="tmp-pwd">Temporary password</Label>
            <Input id="tmp-pwd" type="password" value={provisionForm.managerPassword} onChange={(e) => setProvisionForm((c) => ({ ...c, managerPassword: e.target.value }))} required />
          </FieldGroup>

          <div className="md:col-span-2 xl:col-span-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">Office</p>
          </div>
          <FieldGroup>
            <Label htmlFor="off-name">Office name</Label>
            <Input id="off-name" value={provisionForm.officeName} onChange={(e) => setProvisionForm((c) => ({ ...c, officeName: e.target.value }))} required />
          </FieldGroup>
          <FieldGroup className="xl:col-span-2">
            <Label htmlFor="off-address">Address</Label>
            <Input id="off-address" value={provisionForm.officeAddress} onChange={(e) => setProvisionForm((c) => ({ ...c, officeAddress: e.target.value }))} required />
          </FieldGroup>
          <FieldGroup>
            <Label htmlFor="off-tz">Timezone</Label>
            <Input id="off-tz" value={provisionForm.officeTimezone} onChange={(e) => setProvisionForm((c) => ({ ...c, officeTimezone: e.target.value }))} required />
          </FieldGroup>
          <FieldGroup>
            <Label htmlFor="off-cap">Capacity</Label>
            <Input id="off-cap" type="number" min="0" value={provisionForm.officeCapacity} onChange={(e) => setProvisionForm((c) => ({ ...c, officeCapacity: Number(e.target.value) || 0 }))} />
          </FieldGroup>

          <div className="md:col-span-2 xl:col-span-4 flex justify-end">
            <Button type="submit" disabled={creatingWorkspace}>
              <Building2 className="h-4 w-4" />
              {creatingWorkspace ? "Provisioning..." : provisionForm.organizationMode === "new" ? "Create org, manager & office" : "Create manager & office"}
            </Button>
          </div>
        </form>
      </SectionCard>

      <div className="grid gap-5 xl:grid-cols-2">
        <SectionCard
          title="Current managers"
          description="Search, edit, and save managers."
          action={
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-muted-foreground)]" />
              <Input className="pl-8" value={managerSearch} onChange={(e) => setManagerSearch(e.target.value)} placeholder="Search managers" />
            </div>
          }
        >
          {busy ? (
            <div className="space-y-3">
              <Skeleton className="h-24 w-full rounded-lg" />
              <Skeleton className="h-24 w-full rounded-lg" />
            </div>
          ) : filteredManagers.length === 0 ? (
            <EmptyState title="No managers found" description="Provision a workspace or change the search term." />
          ) : (
            <div className="space-y-2.5">
              {filteredManagers.map((manager) => {
                const draft = managerDrafts[manager.id];
                if (!draft) return null;
                return (
                  <div key={manager.id} className="rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/30 p-3">
                    <div className="mb-3 grid gap-2.5 md:grid-cols-2">
                      <FieldGroup>
                        <Label>Name</Label>
                        <Input value={draft.name} onChange={(e) => setManagerDrafts((c) => ({ ...c, [manager.id]: { ...c[manager.id], name: e.target.value } }))} />
                      </FieldGroup>
                      <FieldGroup>
                        <Label>Email</Label>
                        <Input type="email" value={draft.email} onChange={(e) => setManagerDrafts((c) => ({ ...c, [manager.id]: { ...c[manager.id], email: e.target.value } }))} />
                      </FieldGroup>
                      <FieldGroup>
                        <Label>Employee ID</Label>
                        <Input value={draft.employeeId} onChange={(e) => setManagerDrafts((c) => ({ ...c, [manager.id]: { ...c[manager.id], employeeId: e.target.value } }))} />
                      </FieldGroup>
                      <FieldGroup>
                        <Label>Organization</Label>
                        <select
                          className="flex h-9 w-full rounded-md border border-[var(--color-input)] bg-[var(--color-card)] px-3 py-1 text-base shadow-sm sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]"
                          value={draft.organizationId}
                          onChange={(e) => setManagerDrafts((c) => ({ ...c, [manager.id]: { ...c[manager.id], organizationId: e.target.value } }))}
                        >
                          <option value="">Select organization</option>
                          {organizations.map((org) => <option key={org._id} value={org._id}>{org.name}</option>)}
                        </select>
                      </FieldGroup>
                    </div>
                    <div className="flex items-center justify-between gap-3 text-xs text-[var(--color-muted-foreground)]">
                      <span>{manager.workspaceName ? `Office: ${manager.workspaceName}` : "No office assigned"}</span>
                      <Button variant="outline" size="sm" onClick={() => void handleUpdateManager(manager.id)} disabled={savingManagerId === manager.id}>
                        <Save className="h-3.5 w-3.5" />
                        {savingManagerId === manager.id ? "Saving..." : "Save"}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>

        <SectionCard
          title="Current offices"
          description="Search, edit, and save offices."
          action={
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-muted-foreground)]" />
              <Input className="pl-8" value={officeSearch} onChange={(e) => setOfficeSearch(e.target.value)} placeholder="Search offices" />
            </div>
          }
        >
          {busy ? (
            <div className="space-y-3">
              <Skeleton className="h-28 w-full rounded-lg" />
              <Skeleton className="h-28 w-full rounded-lg" />
            </div>
          ) : filteredOffices.length === 0 ? (
            <EmptyState title="No offices found" description="Provision an office or change the search term." />
          ) : (
            <div className="space-y-2.5">
              {filteredOffices.map((office) => {
                const draft = officeDrafts[office.id];
                if (!draft) return null;
                return (
                  <div key={office.id} className="rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/30 p-3">
                    <div className="mb-3 grid gap-2.5 md:grid-cols-2">
                      <FieldGroup>
                        <Label>Office name</Label>
                        <Input value={draft.name} onChange={(e) => setOfficeDrafts((c) => ({ ...c, [office.id]: { ...c[office.id], name: e.target.value } }))} />
                      </FieldGroup>
                      <FieldGroup>
                        <Label>Manager</Label>
                        <select
                          className="flex h-9 w-full rounded-md border border-[var(--color-input)] bg-[var(--color-card)] px-3 py-1 text-base shadow-sm sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]"
                          value={draft.managerId}
                          onChange={(e) => setOfficeDrafts((c) => ({ ...c, [office.id]: { ...c[office.id], managerId: e.target.value } }))}
                        >
                          <option value="">Select manager</option>
                          {managers.filter((m) => !m.locationId || m.locationId === office.id).map((m) => (
                            <option key={m.id} value={m.id}>{m.name} · {m.organizationName}</option>
                          ))}
                        </select>
                      </FieldGroup>
                      <FieldGroup className="md:col-span-2">
                        <Label>Address</Label>
                        <Input value={draft.address} onChange={(e) => setOfficeDrafts((c) => ({ ...c, [office.id]: { ...c[office.id], address: e.target.value } }))} />
                      </FieldGroup>
                      <FieldGroup>
                        <Label>Timezone</Label>
                        <Input value={draft.timezone} onChange={(e) => setOfficeDrafts((c) => ({ ...c, [office.id]: { ...c[office.id], timezone: e.target.value } }))} />
                      </FieldGroup>
                      <FieldGroup>
                        <Label>Capacity</Label>
                        <Input type="number" min="0" value={draft.capacity} onChange={(e) => setOfficeDrafts((c) => ({ ...c, [office.id]: { ...c[office.id], capacity: Number(e.target.value) || 0 } }))} />
                      </FieldGroup>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--color-muted-foreground)]">
                      <div className="flex flex-wrap items-center gap-3">
                        <span>{office.organizationName}</span>
                        <span>Invite: <span className="font-mono font-semibold">{office.inviteCode}</span></span>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={draft.isActive}
                            className="h-3.5 w-3.5 rounded border-[var(--color-border)] accent-[var(--color-primary)]"
                            onChange={(e) => setOfficeDrafts((c) => ({ ...c, [office.id]: { ...c[office.id], isActive: e.target.checked } }))}
                          />
                          Active
                        </label>
                      </div>
                      <Button variant="outline" size="sm" onClick={() => void handleUpdateOffice(office.id)} disabled={savingOfficeId === office.id}>
                        <Save className="h-3.5 w-3.5" />
                        {savingOfficeId === office.id ? "Saving..." : "Save"}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>
      </div>

      {!busy && managersWithoutOffice.length > 0 && (
        <SectionCard title="Needs attention" description="These managers belong to an organization but still do not have an office assigned.">
          <div className="space-y-2">
            {managersWithoutOffice.map((manager) => (
              <div key={manager.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--color-warning-border)] bg-[var(--color-warning-muted)] px-4 py-3">
                <div>
                  <p className="text-sm font-semibold text-[var(--color-foreground)]">{manager.name}</p>
                  <p className="text-xs text-[var(--color-muted-foreground)]">{manager.organizationName} · {manager.email}</p>
                </div>
                <span className="text-xs font-semibold text-[var(--color-warning-text)]">Waiting for office assignment</span>
              </div>
            ))}
          </div>
        </SectionCard>
      )}
    </PageContainer>
  );
}
