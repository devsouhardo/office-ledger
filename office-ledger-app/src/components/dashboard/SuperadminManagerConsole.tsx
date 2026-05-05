"use client";

import { useEffect, useMemo, useState } from "react";
import { Building2, Save, Search, ShieldCheck } from "lucide-react";
import { EmptyState, PageHeader, SectionCard } from "@/components/app/ui";

interface OrganizationOption {
  _id: string;
  name: string;
  billingEmail?: string;
}

interface ManagerRecord {
  id: string;
  name: string;
  email: string;
  employeeId: string;
  organizationId: string | null;
  organizationName: string;
  locationId: string | null;
  workspaceName: string | null;
  createdAt: string;
}

interface OfficeRecord {
  id: string;
  name: string;
  address: string;
  timezone: string;
  officeStartTime: string;
  officeEndTime: string;
  capacity: number;
  inviteCode: string;
  isActive: boolean;
  organizationId: string | null;
  organizationName: string;
  managerId: string | null;
  managerName: string;
  managerEmail: string | null;
}

interface ManagerFormState {
  name: string;
  email: string;
  employeeId: string;
  organizationId: string;
}

interface OfficeDraft {
  name: string;
  address: string;
  timezone: string;
  capacity: number;
  managerId: string;
  isActive: boolean;
}

interface ProvisionFormState {
  organizationMode: "existing" | "new";
  organizationId: string;
  organizationName: string;
  billingEmail: string;
  managerName: string;
  managerEmail: string;
  managerEmployeeId: string;
  managerPassword: string;
  officeName: string;
  officeAddress: string;
  officeTimezone: string;
  officeCapacity: number;
}

const EMPTY_PROVISION_FORM: ProvisionFormState = {
  organizationMode: "existing",
  organizationId: "",
  organizationName: "",
  billingEmail: "",
  managerName: "",
  managerEmail: "",
  managerEmployeeId: "",
  managerPassword: "",
  officeName: "",
  officeAddress: "",
  officeTimezone: "Asia/Dhaka",
  officeCapacity: 0,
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

  if (!managersResponse.ok) {
    throw new Error(managersData.error || "Failed to load managers.");
  }

  if (!officesResponse.ok) {
    throw new Error(officesData.error || "Failed to load offices.");
  }

  return {
    managers: Array.isArray(managersData.managers) ? (managersData.managers as ManagerRecord[]) : [],
    organizations: Array.isArray(organizationsData.organizations)
      ? (organizationsData.organizations as OrganizationOption[])
      : [],
    offices: Array.isArray(officesData.locations) ? (officesData.locations as OfficeRecord[]) : [],
  };
}

function createManagerDrafts(managers: ManagerRecord[]) {
  return Object.fromEntries(
    managers.map((manager) => [
      manager.id,
      {
        name: manager.name,
        email: manager.email,
        employeeId: manager.employeeId,
        organizationId: manager.organizationId ?? "",
      },
    ]),
  );
}

function createOfficeDrafts(offices: OfficeRecord[]) {
  return Object.fromEntries(
    offices.map((office) => [
      office.id,
      {
        name: office.name,
        address: office.address,
        timezone: office.timezone,
        capacity: office.capacity,
        managerId: office.managerId ?? "",
        isActive: office.isActive,
      },
    ]),
  );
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

  const applyConsoleData = (data: {
    managers: ManagerRecord[];
    organizations: OrganizationOption[];
    offices: OfficeRecord[];
  }) => {
    setManagers(data.managers);
    setOrganizations(data.organizations);
    setOffices(data.offices);
    setManagerDrafts(createManagerDrafts(data.managers));
    setOfficeDrafts(createOfficeDrafts(data.offices));
  };

  useEffect(() => {
    let cancelled = false;

    const loadData = async () => {
      try {
        setBusy(true);
        const data = await fetchAdminConsoleData();
        if (cancelled) {
          return;
        }

        applyConsoleData(data);
        setErrorText("");
      } catch (error: unknown) {
        if (!cancelled) {
          setErrorText(error instanceof Error ? error.message : "Failed to load admin console.");
        }
      } finally {
        if (!cancelled) {
          setBusy(false);
        }
      }
    };

    void loadData();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setProvisionForm((current) => {
      if (organizations.length === 0) {
        if (current.organizationMode === "new" && !current.organizationId) {
          return current;
        }

        return {
          ...current,
          organizationMode: "new",
          organizationId: "",
        };
      }

      if (current.organizationMode === "existing" && !current.organizationId) {
        return { ...current, organizationId: organizations[0]._id };
      }

      return current;
    });
  }, [organizations]);

  const showMessage = (message: string) => {
    setSuccessText(message);
    window.setTimeout(() => setSuccessText(""), 3200);
  };

  const managersWithoutOffice = useMemo(
    () => managers.filter((manager) => !manager.locationId && manager.organizationId),
    [managers],
  );

  const filteredManagers = useMemo(() => {
    const query = managerSearch.trim().toLowerCase();
    if (!query) {
      return managers;
    }

    return managers.filter((manager) =>
      [manager.name, manager.email, manager.employeeId, manager.organizationName, manager.workspaceName ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(query),
    );
  }, [managerSearch, managers]);

  const filteredOffices = useMemo(() => {
    const query = officeSearch.trim().toLowerCase();
    if (!query) {
      return offices;
    }

    return offices.filter((office) =>
      [office.name, office.address, office.managerName, office.organizationName, office.inviteCode]
        .join(" ")
        .toLowerCase()
        .includes(query),
    );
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
      if (!response.ok) {
        throw new Error(data.error || "Failed to provision workspace.");
      }

      const refreshedData = await fetchAdminConsoleData();
      applyConsoleData(refreshedData);
      setProvisionForm({
        ...EMPTY_PROVISION_FORM,
        organizationMode: "existing",
        organizationId: data.organization.id,
        officeTimezone: provisionForm.officeTimezone,
      });
      showMessage(`Workspace created. Invite code: ${data.location.inviteCode}`);
    } catch (error: unknown) {
      setErrorText(error instanceof Error ? error.message : "Failed to provision workspace.");
    } finally {
      setCreatingWorkspace(false);
    }
  };

  const handleUpdateManager = async (managerId: string) => {
    const draft = managerDrafts[managerId];
    if (!draft) {
      return;
    }

    setSavingManagerId(managerId);
    setErrorText("");

    try {
      const response = await fetch(`/api/managers/${managerId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Failed to update manager.");
      }

      const organizationName =
        organizations.find((organization) => organization._id === (data.manager.organizationId ?? ""))?.name ??
        "Unassigned";

      setManagers((current) =>
        current.map((manager) =>
          manager.id === managerId
            ? {
                ...manager,
                name: data.manager.name,
                email: data.manager.email,
                employeeId: data.manager.employeeId,
                organizationId: data.manager.organizationId,
                organizationName,
                locationId: data.manager.locationId,
                workspaceName:
                  data.manager.locationId && manager.locationId === data.manager.locationId
                    ? manager.workspaceName
                    : null,
              }
            : manager,
        ),
      );
      setOffices((current) =>
        current.map((office) =>
          office.managerId === managerId && data.manager.locationId !== office.id
            ? { ...office, managerId: null, managerName: "Unassigned", managerEmail: null }
            : office,
        ),
      );
      showMessage("Manager updated.");
    } catch (error: unknown) {
      setErrorText(error instanceof Error ? error.message : "Failed to update manager.");
    } finally {
      setSavingManagerId(null);
    }
  };

  const handleUpdateOffice = async (officeId: string) => {
    const draft = officeDrafts[officeId];
    if (!draft) {
      return;
    }

    setSavingOfficeId(officeId);
    setErrorText("");

    try {
      const response = await fetch(`/api/locations/${officeId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Failed to update office.");
      }

      const manager = managers.find((item) => item.id === data.location.managerId);

      setOffices((current) =>
        current.map((office) =>
          office.id === officeId
            ? {
                ...office,
                name: data.location.name,
                address: data.location.address,
                timezone: data.location.timezone,
                capacity: data.location.capacity,
                inviteCode: data.location.inviteCode,
                isActive: data.location.isActive,
                organizationId: data.location.organizationId,
                organizationName: manager?.organizationName ?? office.organizationName,
                managerId: data.location.managerId,
                managerName: manager?.name ?? office.managerName,
                managerEmail: manager?.email ?? office.managerEmail,
              }
            : office,
        ),
      );

      setManagers((current) =>
        current.map((manager) => {
          if (manager.id === data.location.managerId) {
            return { ...manager, locationId: officeId, workspaceName: data.location.name };
          }

          if (manager.locationId === officeId) {
            return { ...manager, locationId: null, workspaceName: null };
          }

          return manager;
        }),
      );

      showMessage("Office updated.");
    } catch (error: unknown) {
      setErrorText(error instanceof Error ? error.message : "Failed to update office.");
    } finally {
      setSavingOfficeId(null);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader
        eyebrow="Superadmin"
        title="Managers and offices"
        description="Provision an organization, manager, and office in one pass, then manage current records below."
      />

      {errorText ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
          {errorText}
        </div>
      ) : null}
      {successText ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700">
          {successText}
        </div>
      ) : null}

      <SectionCard
        title="Provision workspace"
        description="This flow creates a valid setup end-to-end so managers never get stranded without an organization or office."
      >
        <form onSubmit={handleProvisionWorkspace} className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <div className="md:col-span-2 xl:col-span-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-600 text-white">
                <ShieldCheck className="h-5 w-5" />
              </span>
              <div className="space-y-2">
                <p className="font-semibold text-slate-900">One action, complete provisioning</p>
                <p className="text-sm text-slate-600">
                  Choose an existing organization or create a new one, then define the manager and office together.
                </p>
              </div>
            </div>
          </div>

          <div className="md:col-span-2 xl:col-span-4">
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.24em] text-slate-400">Organization</p>
            <div className="grid gap-3 md:grid-cols-2">
              <button
                type="button"
                className={`rounded-2xl border px-4 py-3 text-left transition ${
                  provisionForm.organizationMode === "existing"
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-white text-slate-700"
                }`}
                onClick={() =>
                  setProvisionForm((current) => ({
                    ...current,
                    organizationMode: "existing",
                    organizationId: current.organizationId || organizations[0]?._id || "",
                  }))
                }
                disabled={organizations.length === 0}
              >
                <p className="font-semibold">Use existing organization</p>
                <p className="mt-1 text-sm opacity-80">
                  {organizations.length === 0 ? "Create one first below." : "Attach the manager and office to an existing org."}
                </p>
              </button>
              <button
                type="button"
                className={`rounded-2xl border px-4 py-3 text-left transition ${
                  provisionForm.organizationMode === "new"
                    ? "border-emerald-600 bg-emerald-600 text-white"
                    : "border-slate-200 bg-white text-slate-700"
                }`}
                onClick={() =>
                  setProvisionForm((current) => ({
                    ...current,
                    organizationMode: "new",
                    organizationId: "",
                  }))
                }
              >
                <p className="font-semibold">Create new organization</p>
                <p className="mt-1 text-sm opacity-80">Provision a brand-new org, manager, and office together.</p>
              </button>
            </div>
          </div>

          {provisionForm.organizationMode === "existing" ? (
            <div className="input-shell md:col-span-2 xl:col-span-4">
              <label className="input-label">Organization</label>
              <select
                className="input-control"
                value={provisionForm.organizationId}
                onChange={(event) =>
                  setProvisionForm((current) => ({ ...current, organizationId: event.target.value }))
                }
                required
              >
                <option value="">Select organization</option>
                {organizations.map((organization) => (
                  <option key={organization._id} value={organization._id}>
                    {organization.name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <>
              <div className="input-shell md:col-span-1 xl:col-span-2">
                <label className="input-label">Organization name</label>
                <input
                  className="input-control"
                  value={provisionForm.organizationName}
                  onChange={(event) =>
                    setProvisionForm((current) => ({ ...current, organizationName: event.target.value }))
                  }
                  required
                />
              </div>
              <div className="input-shell md:col-span-1 xl:col-span-2">
                <label className="input-label">Billing email</label>
                <input
                  className="input-control"
                  type="email"
                  value={provisionForm.billingEmail}
                  onChange={(event) =>
                    setProvisionForm((current) => ({ ...current, billingEmail: event.target.value }))
                  }
                  required
                />
              </div>
            </>
          )}

          <div className="md:col-span-2 xl:col-span-4">
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.24em] text-slate-400">Manager account</p>
          </div>
          <div className="input-shell">
            <label className="input-label">Manager name</label>
            <input
              className="input-control"
              value={provisionForm.managerName}
              onChange={(event) => setProvisionForm((current) => ({ ...current, managerName: event.target.value }))}
              required
            />
          </div>
          <div className="input-shell">
            <label className="input-label">Manager email</label>
            <input
              className="input-control"
              type="email"
              value={provisionForm.managerEmail}
              onChange={(event) => setProvisionForm((current) => ({ ...current, managerEmail: event.target.value }))}
              required
            />
          </div>
          <div className="input-shell">
            <label className="input-label">Employee ID</label>
            <input
              className="input-control"
              value={provisionForm.managerEmployeeId}
              onChange={(event) =>
                setProvisionForm((current) => ({ ...current, managerEmployeeId: event.target.value }))
              }
              required
            />
          </div>
          <div className="input-shell">
            <label className="input-label">Temporary password</label>
            <input
              className="input-control"
              type="password"
              value={provisionForm.managerPassword}
              onChange={(event) =>
                setProvisionForm((current) => ({ ...current, managerPassword: event.target.value }))
              }
              required
            />
          </div>

          <div className="md:col-span-2 xl:col-span-4">
            <p className="mb-2 text-xs font-bold uppercase tracking-[0.24em] text-slate-400">Office</p>
          </div>
          <div className="input-shell">
            <label className="input-label">Office name</label>
            <input
              className="input-control"
              value={provisionForm.officeName}
              onChange={(event) => setProvisionForm((current) => ({ ...current, officeName: event.target.value }))}
              required
            />
          </div>
          <div className="input-shell xl:col-span-2">
            <label className="input-label">Address</label>
            <input
              className="input-control"
              value={provisionForm.officeAddress}
              onChange={(event) =>
                setProvisionForm((current) => ({ ...current, officeAddress: event.target.value }))
              }
              required
            />
          </div>
          <div className="input-shell">
            <label className="input-label">Timezone</label>
            <input
              className="input-control"
              value={provisionForm.officeTimezone}
              onChange={(event) =>
                setProvisionForm((current) => ({ ...current, officeTimezone: event.target.value }))
              }
              required
            />
          </div>
          <div className="input-shell">
            <label className="input-label">Capacity</label>
            <input
              className="input-control"
              type="number"
              min="0"
              value={provisionForm.officeCapacity}
              onChange={(event) =>
                setProvisionForm((current) => ({
                  ...current,
                  officeCapacity: Number(event.target.value) || 0,
                }))
              }
            />
          </div>

          <div className="md:col-span-2 xl:col-span-4 flex justify-end">
            <button className="cta-primary" type="submit" disabled={creatingWorkspace}>
              <Building2 className="h-4 w-4" />
              {creatingWorkspace
                ? "Provisioning..."
                : provisionForm.organizationMode === "new"
                  ? "Create organization, manager, and office"
                  : "Create manager and office"}
            </button>
          </div>
        </form>
      </SectionCard>

      <div className="grid gap-6 xl:grid-cols-2">
        <SectionCard
          title="Current managers"
          description="Search, edit, and save managers."
          action={
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                className="input-control pl-9"
                value={managerSearch}
                onChange={(event) => setManagerSearch(event.target.value)}
                placeholder="Search managers"
              />
            </div>
          }
        >
          {busy ? (
            <div className="grid gap-3">
              <div className="surface-muted skeleton h-24" />
              <div className="surface-muted skeleton h-24" />
            </div>
          ) : filteredManagers.length === 0 ? (
            <EmptyState title="No managers found" description="Provision a workspace or change the search term." />
          ) : (
            <div className="grid gap-3">
              {filteredManagers.map((manager) => {
                const draft = managerDrafts[manager.id];
                if (!draft) {
                  return null;
                }

                return (
                  <div key={manager.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                    <div className="mb-3 grid gap-3 md:grid-cols-2">
                      <div className="input-shell">
                        <label className="input-label">Name</label>
                        <input
                          className="input-control"
                          value={draft.name}
                          onChange={(event) =>
                            setManagerDrafts((current) => ({
                              ...current,
                              [manager.id]: { ...current[manager.id], name: event.target.value },
                            }))
                          }
                        />
                      </div>
                      <div className="input-shell">
                        <label className="input-label">Email</label>
                        <input
                          className="input-control"
                          type="email"
                          value={draft.email}
                          onChange={(event) =>
                            setManagerDrafts((current) => ({
                              ...current,
                              [manager.id]: { ...current[manager.id], email: event.target.value },
                            }))
                          }
                        />
                      </div>
                      <div className="input-shell">
                        <label className="input-label">Employee ID</label>
                        <input
                          className="input-control"
                          value={draft.employeeId}
                          onChange={(event) =>
                            setManagerDrafts((current) => ({
                              ...current,
                              [manager.id]: { ...current[manager.id], employeeId: event.target.value },
                            }))
                          }
                        />
                      </div>
                      <div className="input-shell">
                        <label className="input-label">Organization</label>
                        <select
                          className="input-control"
                          value={draft.organizationId}
                          onChange={(event) =>
                            setManagerDrafts((current) => ({
                              ...current,
                              [manager.id]: { ...current[manager.id], organizationId: event.target.value },
                            }))
                          }
                        >
                          <option value="">Select organization</option>
                          {organizations.map((organization) => (
                            <option key={organization._id} value={organization._id}>
                              {organization.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-3 text-sm text-slate-500">
                      <span>{manager.workspaceName ? `Office: ${manager.workspaceName}` : "No office assigned"}</span>
                      <button
                        type="button"
                        className="cta-secondary"
                        onClick={() => void handleUpdateManager(manager.id)}
                        disabled={savingManagerId === manager.id}
                      >
                        <Save className="h-4 w-4" />
                        {savingManagerId === manager.id ? "Saving..." : "Save"}
                      </button>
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
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                className="input-control pl-9"
                value={officeSearch}
                onChange={(event) => setOfficeSearch(event.target.value)}
                placeholder="Search offices"
              />
            </div>
          }
        >
          {busy ? (
            <div className="grid gap-3">
              <div className="surface-muted skeleton h-28" />
              <div className="surface-muted skeleton h-28" />
            </div>
          ) : filteredOffices.length === 0 ? (
            <EmptyState title="No offices found" description="Provision an office or change the search term." />
          ) : (
            <div className="grid gap-3">
              {filteredOffices.map((office) => {
                const draft = officeDrafts[office.id];
                if (!draft) {
                  return null;
                }

                return (
                  <div key={office.id} className="rounded-2xl border border-slate-200 bg-white p-4">
                    <div className="mb-3 grid gap-3 md:grid-cols-2">
                      <div className="input-shell">
                        <label className="input-label">Office name</label>
                        <input
                          className="input-control"
                          value={draft.name}
                          onChange={(event) =>
                            setOfficeDrafts((current) => ({
                              ...current,
                              [office.id]: { ...current[office.id], name: event.target.value },
                            }))
                          }
                        />
                      </div>
                      <div className="input-shell">
                        <label className="input-label">Manager</label>
                        <select
                          className="input-control"
                          value={draft.managerId}
                          onChange={(event) =>
                            setOfficeDrafts((current) => ({
                              ...current,
                              [office.id]: { ...current[office.id], managerId: event.target.value },
                            }))
                          }
                        >
                          <option value="">Select manager</option>
                          {managers
                            .filter((manager) => !manager.locationId || manager.locationId === office.id)
                            .map((manager) => (
                              <option key={manager.id} value={manager.id}>
                                {manager.name} · {manager.organizationName}
                              </option>
                            ))}
                        </select>
                      </div>
                      <div className="input-shell md:col-span-2">
                        <label className="input-label">Address</label>
                        <input
                          className="input-control"
                          value={draft.address}
                          onChange={(event) =>
                            setOfficeDrafts((current) => ({
                              ...current,
                              [office.id]: { ...current[office.id], address: event.target.value },
                            }))
                          }
                        />
                      </div>
                      <div className="input-shell">
                        <label className="input-label">Timezone</label>
                        <input
                          className="input-control"
                          value={draft.timezone}
                          onChange={(event) =>
                            setOfficeDrafts((current) => ({
                              ...current,
                              [office.id]: { ...current[office.id], timezone: event.target.value },
                            }))
                          }
                        />
                      </div>
                      <div className="input-shell">
                        <label className="input-label">Capacity</label>
                        <input
                          className="input-control"
                          type="number"
                          min="0"
                          value={draft.capacity}
                          onChange={(event) =>
                            setOfficeDrafts((current) => ({
                              ...current,
                              [office.id]: { ...current[office.id], capacity: Number(event.target.value) || 0 },
                            }))
                          }
                        />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-500">
                      <div className="flex flex-wrap items-center gap-3">
                        <span>{office.organizationName}</span>
                        <span>Invite: {office.inviteCode}</span>
                        <label className="inline-flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={draft.isActive}
                            onChange={(event) =>
                              setOfficeDrafts((current) => ({
                                ...current,
                                [office.id]: { ...current[office.id], isActive: event.target.checked },
                              }))
                            }
                          />
                          Active
                        </label>
                      </div>
                      <button
                        type="button"
                        className="cta-secondary"
                        onClick={() => void handleUpdateOffice(office.id)}
                        disabled={savingOfficeId === office.id}
                      >
                        <Save className="h-4 w-4" />
                        {savingOfficeId === office.id ? "Saving..." : "Save"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </SectionCard>
      </div>

      {!busy && managersWithoutOffice.length > 0 ? (
        <SectionCard
          title="Needs attention"
          description="These managers belong to an organization but still do not have an office assigned."
        >
          <div className="grid gap-3">
            {managersWithoutOffice.map((manager) => (
              <div
                key={manager.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3"
              >
                <div>
                  <p className="font-semibold text-slate-900">{manager.name}</p>
                  <p className="text-sm text-slate-600">
                    {manager.organizationName} · {manager.email}
                  </p>
                </div>
                <span className="text-sm font-semibold text-amber-700">Waiting for office assignment</span>
              </div>
            ))}
          </div>
        </SectionCard>
      ) : null}
    </div>
  );
}
