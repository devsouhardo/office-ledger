"use client";

import { useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, Building2, CreditCard, HeartPulse, RefreshCw, Search, ShieldCheck, Trash2 } from "lucide-react";
import { PageContainer, PageHeader, SectionCard, StatCard, EmptyState, InlineAlert } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type OrgRow = {
  id: string;
  name: string;
  billingEmail: string;
  platformStatus: "active" | "suspended" | "deleted" | "purging";
  suspensionReason?: string | null;
  internalTags: string[];
  internalNote?: string | null;
  createdAt: string;
  owner: null | { name: string; email: string; phone?: string };
  memberCount: number;
  locationCount: number;
  subscription: {
    status: string;
    effectiveStatus: string;
    currentPeriodEnd?: string | null;
    graceEndsAt?: string | null;
    plan?: null | { name: string; amount: number; currency: string };
  };
};

type BillingRow = {
  organizationId: string;
  organizationName: string;
  billingEmail: string;
  platformStatus: string;
  status: string;
  effectiveStatus: string;
  currentPeriodEnd?: string | null;
  graceEndsAt?: string | null;
  planName: string;
  amount: number;
  currency: string;
};

type AuditRow = {
  id: string;
  organizationName: string;
  action: string;
  targetType: string;
  reason?: string | null;
  createdAt: string;
};

type HealthCheck = {
  severity: "high" | "medium" | "low";
  organizationId: string;
  organizationName: string;
  code: string;
  message: string;
};

type ProvisionFormState = {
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
};

export type SuperadminConsoleSection = "overview" | "organizations" | "billing" | "provisioning" | "audit" | "health";

type ReasonAction = {
  title: string;
  description: string;
  confirmLabel: string;
  run: (reason: string) => Promise<boolean>;
};

const EMPTY_PROVISION_FORM: ProvisionFormState = {
  organizationMode: "new",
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

function statusVariant(status?: string): "default" | "secondary" | "warning" | "danger" | "outline" {
  if (status === "active") return "default";
  if (status === "purging" || status === "grace") return "warning";
  if (status === "expired" || status === "suspended" || status === "cancelled" || status === "deleted") return "danger";
  return "outline";
}

function formatDate(value?: string | null) {
  if (!value) return "Not set";
  return new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function formatMoney(amount?: number, currency = "BDT") {
  return `${currency} ${Number(amount ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { cache: "no-store" });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || "Request failed.");
  return data as T;
}

export default function SuperadminManagerConsole({ section = "overview" }: { section?: SuperadminConsoleSection }) {
  const [overview, setOverview] = useState<Record<string, number>>({});
  const [organizations, setOrganizations] = useState<OrgRow[]>([]);
  const [billingRows, setBillingRows] = useState<BillingRow[]>([]);
  const [auditRows, setAuditRows] = useState<AuditRow[]>([]);
  const [healthChecks, setHealthChecks] = useState<HealthCheck[]>([]);
  const [orgSearch, setOrgSearch] = useState("");
  const [billingSearch, setBillingSearch] = useState("");
  const [auditSearch, setAuditSearch] = useState("");
  const [reasonAction, setReasonAction] = useState<ReasonAction | null>(null);
  const [reasonDraft, setReasonDraft] = useState("");
  const [reasonError, setReasonError] = useState("");
  const [supportNote, setSupportNote] = useState("");
  const [selectedOrg, setSelectedOrg] = useState<OrgRow | null>(null);
  const [provisionForm, setProvisionForm] = useState<ProvisionFormState>(EMPTY_PROVISION_FORM);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [errorText, setErrorText] = useState("");
  const [successText, setSuccessText] = useState("");

  const [purgeStep, setPurgeStep] = useState<{
    org: OrgRow;
    step: "confirm" | "execute";
    token?: string;
    expiresAt?: number;
  } | null>(null);
  const [purgeReason, setPurgeReason] = useState("");
  const [purgeConfirmSlug, setPurgeConfirmSlug] = useState("");
  const [purgeExecuteSlug, setPurgeExecuteSlug] = useState("");
  const [purgeError, setPurgeError] = useState("");
  const [purgeCountdown, setPurgeCountdown] = useState("");

  const activeOrganizations = useMemo(() => organizations.filter((org) => org.platformStatus === "active"), [organizations]);

  const showSuccess = (message: string) => {
    setSuccessText(message);
    window.setTimeout(() => setSuccessText(""), 2800);
  };

  const loadAll = async () => {
    setLoading(true);
    setErrorText("");
    try {
      const [overviewData, orgData, billingData, auditData, healthData] = await Promise.all([
        getJson<{ metrics: Record<string, number> }>("/api/superadmin/overview"),
        getJson<{ organizations: OrgRow[] }>(`/api/superadmin/organizations?search=${encodeURIComponent(orgSearch)}&pageSize=50`),
        getJson<{ rows: BillingRow[] }>(`/api/superadmin/billing?search=${encodeURIComponent(billingSearch)}&pageSize=50`),
        getJson<{ logs: AuditRow[] }>(`/api/superadmin/audit?action=${encodeURIComponent(auditSearch)}&pageSize=50`),
        getJson<{ checks: HealthCheck[] }>("/api/superadmin/health"),
      ]);
      setOverview(overviewData.metrics ?? {});
      setOrganizations(orgData.organizations ?? []);
      setBillingRows(billingData.rows ?? []);
      setAuditRows(auditData.logs ?? []);
      setHealthChecks(healthData.checks ?? []);
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "Failed to load superadmin console.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const expiresAt = purgeStep?.step === "execute" ? purgeStep.expiresAt : undefined;
    if (!expiresAt) {
      setPurgeCountdown("");
      return;
    }
    const tick = () => {
      const remaining = Math.max(0, expiresAt - Date.now());
      if (remaining <= 0) {
        setPurgeCountdown("expired");
        return;
      }
      const mins = Math.floor(remaining / 60000);
      const secs = Math.floor((remaining % 60000) / 1000);
      setPurgeCountdown(`${mins}:${String(secs).padStart(2, "0")}`);
    };
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [purgeStep?.step, purgeStep?.expiresAt]);

  const purgeTokenExpired = purgeCountdown === "expired";

  const openReasonPrompt = (action: ReasonAction) => {
    setReasonAction(action);
    setReasonDraft("");
    setReasonError("");
  };

  const closeReasonPrompt = () => {
    if (busy) return;
    setReasonAction(null);
    setReasonDraft("");
    setReasonError("");
  };

  const submitReasonPrompt = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!reasonAction) return;
    const actionReason = reasonDraft.trim();
    if (!actionReason) {
      setReasonError("Enter a reason before continuing.");
      return;
    }
    setReasonError("");
    const succeeded = await reasonAction.run(actionReason);
    if (succeeded) closeReasonPrompt();
  };

  const executeOrgAction = async (organizationId: string, action: string, actionReason: string, patch: Record<string, unknown> = {}) => {
    setBusy(`${organizationId}:${action}`);
    setErrorText("");
    try {
      const response = await fetch(`/api/superadmin/organizations/${organizationId}/actions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, reason: actionReason, ...patch }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Organization action failed.");
      showSuccess("Organization action completed.");
      await loadAll();
      return true;
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "Organization action failed.");
      return false;
    } finally {
      setBusy("");
    }
  };

  const requestOrgAction = (organizationId: string, action: string, label: string, patch: Record<string, unknown> = {}) => {
    openReasonPrompt({
      title: label,
      description: "Record why this platform operation is being performed. The reason will be stored in the audit trail.",
      confirmLabel: label,
      run: (actionReason) => executeOrgAction(organizationId, action, actionReason, patch),
    });
  };

  const executeBillingAction = async (organizationId: string, action: string, actionReason: string) => {
    setBusy(`${organizationId}:${action}`);
    setErrorText("");
    try {
      const response = await fetch("/api/superadmin/billing/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationId, action, reason: actionReason }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Billing action failed.");
      showSuccess("Billing action completed.");
      await loadAll();
      return true;
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "Billing action failed.");
      return false;
    } finally {
      setBusy("");
    }
  };

  const requestBillingAction = (organizationId: string, action: string, label: string) => {
    openReasonPrompt({
      title: label,
      description: "Record why this billing override is being performed. The reason will be stored in the audit trail.",
      confirmLabel: label,
      run: (actionReason) => executeBillingAction(organizationId, action, actionReason),
    });
  };

  const startPurge = (org: OrgRow) => {
    setPurgeStep({ org, step: "confirm" });
    setPurgeReason("");
    setPurgeConfirmSlug("");
    setPurgeExecuteSlug("");
    setPurgeError("");
    setPurgeCountdown("");
  };

  const resetPurgeState = () => {
    setPurgeStep(null);
    setPurgeReason("");
    setPurgeConfirmSlug("");
    setPurgeExecuteSlug("");
    setPurgeError("");
    setPurgeCountdown("");
  };

  const closePurge = () => {
    if (busy.startsWith("purge-confirm:") || busy.startsWith("purge-execute:")) return;
    resetPurgeState();
  };

  const submitPurgeConfirm = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!purgeStep || purgeStep.step !== "confirm") return;

    const reason = purgeReason.trim();
    const slug = purgeConfirmSlug.trim();
    if (!reason) {
      setPurgeError("Enter a reason before continuing.");
      return;
    }
    if (slug !== purgeStep.org.name) {
      setPurgeError(`Type the exact organization name: "${purgeStep.org.name}"`);
      return;
    }

    setPurgeError("");
    setBusy(`purge-confirm:${purgeStep.org.id}`);
    try {
      const response = await fetch(`/api/superadmin/organizations/${purgeStep.org.id}/purge-confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmationSlug: slug, reason }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Purge confirmation failed.");
      if (!data?.confirmationToken || !data?.expiresAt) {
        throw new Error("Invalid confirmation response from server.");
      }

      setPurgeStep({
        org: purgeStep.org,
        step: "execute",
        token: data.confirmationToken,
        expiresAt: data.expiresAt,
      });
      setPurgeExecuteSlug("");
    } catch (error) {
      setPurgeError(error instanceof Error ? error.message : "Purge confirmation failed.");
    } finally {
      setBusy("");
    }
  };

  const submitPurgeExecute = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!purgeStep || purgeStep.step !== "execute" || !purgeStep.token) return;
    if (purgeTokenExpired) {
      setPurgeError("Confirmation token has expired. Close and start again.");
      return;
    }

    const reason = purgeReason.trim();
    const slug = purgeExecuteSlug.trim();
    if (!reason) {
      setPurgeError("Reason is missing. Close and start again.");
      return;
    }
    if (slug !== purgeStep.org.name) {
      setPurgeError(`Type the exact organization name: "${purgeStep.org.name}"`);
      return;
    }

    setPurgeError("");
    setBusy(`purge-execute:${purgeStep.org.id}`);
    try {
      const response = await fetch(`/api/superadmin/organizations/${purgeStep.org.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmationToken: purgeStep.token, reason }),
      });
      const data = await response.json().catch(() => null) as { error?: string; organizationName?: string } | null;
      if (!response.ok) throw new Error(data?.error || "Purge execution failed.");

      const purgedId = purgeStep.org.id;
      showSuccess(`Organization "${data?.organizationName ?? purgeStep.org.name}" has been permanently deleted.`);
      if (selectedOrg?.id === purgedId) setSelectedOrg(null);
      resetPurgeState();
      await loadAll();
    } catch (error) {
      setPurgeError(error instanceof Error ? error.message : "Purge execution failed.");
    } finally {
      setBusy("");
    }
  };

  const addSupportNote = async () => {
    if (!selectedOrg || !supportNote.trim()) return;
    setBusy("support-note");
    setErrorText("");
    try {
      const response = await fetch(`/api/superadmin/organizations/${selectedOrg.id}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: supportNote }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Failed to add support note.");
      setSupportNote("");
      showSuccess("Support note added.");
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "Failed to add support note.");
    } finally {
      setBusy("");
    }
  };

  const provisionWorkspace = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy("provision");
    setErrorText("");
    try {
      const response = await fetch("/api/superadmin/provision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(provisionForm),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Failed to provision workspace.");
      setProvisionForm({ ...EMPTY_PROVISION_FORM, organizationMode: "existing", organizationId: data.organization.id });
      showSuccess(`Workspace provisioned. Invite code: ${data.location.inviteCode}`);
      await loadAll();
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "Failed to provision workspace.");
    } finally {
      setBusy("");
    }
  };

  return (
    <PageContainer variant="wide">
      <PageHeader
        eyebrow="Superadmin"
        title="Platform Operations"
        description="Operate tenants, billing, provisioning, audits, and health checks from controlled internal workflows."
        actions={
          <Button variant="outline" size="sm" onClick={() => void loadAll()} disabled={loading}>
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        }
      />

      {errorText && <div className="rounded-lg border border-[var(--color-danger-border)] bg-[var(--color-danger-muted)] px-4 py-3 text-sm text-[var(--color-danger-text)]">{errorText}</div>}
      {successText && <div className="rounded-lg border border-[var(--color-success-border)] bg-[var(--color-success-muted)] px-4 py-3 text-sm text-[var(--color-success-text)]">{successText}</div>}

      <Tabs value={section}>

        <TabsContent value="overview" className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Organizations" value={String(overview.organizations ?? 0)} icon={Building2} tone="brand" />
            <StatCard label="Active subs" value={String(overview.subscriptionsActive ?? 0)} icon={CreditCard} tone="success" />
            <StatCard label="Grace / expired" value={`${overview.subscriptionsGrace ?? 0} / ${overview.subscriptionsExpired ?? 0}`} icon={Activity} tone="amber" />
            <StatCard label="Health checks" value={String(healthChecks.length)} icon={HeartPulse} tone={healthChecks.length ? "rose" : "success"} />
          </div>
          <SectionCard title="Operational alerts" description="High-signal items that need platform attention.">
            {loading ? <Skeleton className="h-28 w-full" /> : healthChecks.length === 0 ? (
              <EmptyState title="No health issues" description="No missing owners, missing subscriptions, or expired subscriptions detected." />
            ) : (
              <div className="space-y-2">
                {healthChecks.slice(0, 8).map((check) => (
                  <div key={`${check.organizationId}-${check.code}`} className="rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/25 px-4 py-3">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-sm font-semibold text-[var(--color-foreground)]">{check.organizationName}</p>
                      <Badge variant={check.severity === "high" ? "danger" : "warning"}>{check.severity}</Badge>
                    </div>
                    <p className="mt-1 text-sm text-[var(--color-muted-foreground)]">{check.message}</p>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        </TabsContent>

        <TabsContent value="organizations" className="space-y-5">
          <SectionCard
            title="Tenant directory"
            description="Search tenants and run controlled lifecycle actions."
            action={<SearchBox value={orgSearch} onChange={setOrgSearch} onSearch={() => void loadAll()} placeholder="Search organization or billing email" />}
          >
            <div className="space-y-3">
              {organizations.map((org) => (
                <div key={org.id} className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-4">
                  <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-[var(--color-foreground)]">{org.name}</p>
                        <Badge variant={statusVariant(org.platformStatus)}>{org.platformStatus}</Badge>
                        <Badge variant={statusVariant(org.subscription.effectiveStatus)}>{org.subscription.effectiveStatus}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-[var(--color-muted-foreground)]">{org.billingEmail} · Owner: {org.owner?.email ?? "none"} · {org.memberCount} members · {org.locationCount} offices</p>
                      {org.suspensionReason ? <p className="mt-2 text-xs text-[var(--color-danger-text)]">Suspension: {org.suspensionReason}</p> : null}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" size="sm" onClick={() => setSelectedOrg(org)} disabled={Boolean(busy)}>Inspect</Button>
                      {org.platformStatus === "purging" ? (
                        <Badge variant="warning">Purging…</Badge>
                      ) : org.platformStatus === "suspended" ? (
                        <Button size="sm" onClick={() => requestOrgAction(org.id, "reactivate", "Reactivate organization")} disabled={Boolean(busy)}>Reactivate</Button>
                      ) : org.platformStatus === "deleted" ? (
                        <Badge variant="danger">Deleted</Badge>
                      ) : (
                        <Button variant="outline" size="sm" onClick={() => requestOrgAction(org.id, "suspend", "Suspend organization")} disabled={Boolean(busy)}>Suspend</Button>
                      )}
                      {org.platformStatus !== "purging" && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="border-[var(--color-danger-border)] text-[var(--color-danger-text)] hover:bg-[var(--color-danger-muted)]"
                          onClick={() => startPurge(org)}
                          disabled={Boolean(busy)}
                        >
                          Purge
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
              {!loading && organizations.length === 0 ? <EmptyState title="No organizations found" description="Change the search term or provision a workspace." /> : null}
            </div>
          </SectionCard>

          {selectedOrg && (
            <SectionCard title={`Support notes: ${selectedOrg.name}`} description="Internal-only context for future platform operators.">
              <div className="space-y-3">
                <Textarea value={supportNote} onChange={(event) => setSupportNote(event.target.value)} placeholder="Add a support note for this tenant." />
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => void addSupportNote()} disabled={!supportNote.trim() || busy === "support-note"}>Add support note</Button>
                  <Button variant="outline" onClick={() => requestOrgAction(selectedOrg.id, "update_internal_note", "Save organization note", { note: supportNote, tags: [] })} disabled={!supportNote.trim() || Boolean(busy)}>
                    Save as org note
                  </Button>
                </div>
              </div>
            </SectionCard>
          )}
        </TabsContent>

        <TabsContent value="billing" className="space-y-5">
          <SectionCard
            title="Billing operations"
            description="Inspect subscription status and run controlled billing overrides."
            action={<SearchBox value={billingSearch} onChange={setBillingSearch} onSearch={() => void loadAll()} placeholder="Search billing email or tenant" />}
          >
            <div className="space-y-3">
              {billingRows.map((row) => (
                <div key={row.organizationId} className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-4">
                  <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-[var(--color-foreground)]">{row.organizationName}</p>
                        <Badge variant={statusVariant(row.effectiveStatus)}>{row.effectiveStatus}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-[var(--color-muted-foreground)]">{row.billingEmail} · {row.planName} · {formatMoney(row.amount, row.currency)} · Ends {formatDate(row.currentPeriodEnd)}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="outline" size="sm" onClick={() => requestBillingAction(row.organizationId, "comp_month", "Comp 1 month")} disabled={Boolean(busy)}>Comp 1 month</Button>
                      <Button variant="outline" size="sm" onClick={() => requestBillingAction(row.organizationId, "cancel", "Cancel subscription")} disabled={Boolean(busy)}>Cancel</Button>
                      <Button variant="outline" size="sm" onClick={() => requestBillingAction(row.organizationId, "test_reset", "Reset test subscription")} disabled={Boolean(busy)}>Test reset</Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </SectionCard>
        </TabsContent>

        <TabsContent value="provisioning">
          <SectionCard title="Provision workspace" description="Create a tenant, manager owner, and first office from a controlled internal flow.">
            <form onSubmit={provisionWorkspace} className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              <Field label="Organization mode">
                <select className="h-9 rounded-md border border-[var(--color-border)] bg-[var(--color-card)] px-3 text-sm" value={provisionForm.organizationMode} onChange={(event) => setProvisionForm((current) => ({ ...current, organizationMode: event.target.value as "existing" | "new" }))}>
                  <option value="new">Create new</option>
                  <option value="existing">Use existing</option>
                </select>
              </Field>
              {provisionForm.organizationMode === "existing" ? (
                <Field label="Organization">
                  <select className="h-9 rounded-md border border-[var(--color-border)] bg-[var(--color-card)] px-3 text-sm" value={provisionForm.organizationId} onChange={(event) => setProvisionForm((current) => ({ ...current, organizationId: event.target.value }))}>
                    <option value="">Select organization</option>
                    {activeOrganizations.map((org) => <option key={org.id} value={org.id}>{org.name}</option>)}
                  </select>
                </Field>
              ) : (
                <>
                  <Field label="Organization name"><Input value={provisionForm.organizationName} onChange={(event) => setProvisionForm((current) => ({ ...current, organizationName: event.target.value }))} required /></Field>
                  <Field label="Billing email"><Input type="email" value={provisionForm.billingEmail} onChange={(event) => setProvisionForm((current) => ({ ...current, billingEmail: event.target.value }))} required /></Field>
                </>
              )}
              <Field label="Manager name"><Input value={provisionForm.managerName} onChange={(event) => setProvisionForm((current) => ({ ...current, managerName: event.target.value }))} required /></Field>
              <Field label="Manager email"><Input type="email" value={provisionForm.managerEmail} onChange={(event) => setProvisionForm((current) => ({ ...current, managerEmail: event.target.value }))} required /></Field>
              <Field label="Employee ID"><Input value={provisionForm.managerEmployeeId} onChange={(event) => setProvisionForm((current) => ({ ...current, managerEmployeeId: event.target.value }))} required /></Field>
              <Field label="Temporary password"><Input type="password" value={provisionForm.managerPassword} onChange={(event) => setProvisionForm((current) => ({ ...current, managerPassword: event.target.value }))} required /></Field>
              <Field label="Office name"><Input value={provisionForm.officeName} onChange={(event) => setProvisionForm((current) => ({ ...current, officeName: event.target.value }))} required /></Field>
              <Field label="Office address"><Input value={provisionForm.officeAddress} onChange={(event) => setProvisionForm((current) => ({ ...current, officeAddress: event.target.value }))} required /></Field>
              <Field label="Timezone"><Input value={provisionForm.officeTimezone} onChange={(event) => setProvisionForm((current) => ({ ...current, officeTimezone: event.target.value }))} required /></Field>
              <Field label="Capacity"><Input type="number" value={provisionForm.officeCapacity} onChange={(event) => setProvisionForm((current) => ({ ...current, officeCapacity: Number(event.target.value) || 0 }))} /></Field>
              <div className="md:col-span-2 xl:col-span-4 flex justify-end">
                <Button type="submit" disabled={busy === "provision"}><ShieldCheck className="h-4 w-4" />{busy === "provision" ? "Provisioning..." : "Provision workspace"}</Button>
              </div>
            </form>
          </SectionCard>
        </TabsContent>

        <TabsContent value="audit" className="space-y-5">
          <SectionCard
            title="Platform audit"
            description="Global audit stream for controlled tenant operations."
            action={<SearchBox value={auditSearch} onChange={setAuditSearch} onSearch={() => void loadAll()} placeholder="Filter by action" />}
          >
            <div className="space-y-2">
              {auditRows.map((row) => (
                <div key={row.id} className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[var(--color-foreground)]">{row.action}</p>
                    <span className="text-xs text-[var(--color-muted-foreground)]">{new Date(row.createdAt).toLocaleString()}</span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--color-muted-foreground)]">{row.organizationName} · {row.targetType} · {row.reason || "No reason"}</p>
                </div>
              ))}
            </div>
          </SectionCard>
        </TabsContent>

        <TabsContent value="health">
          <SectionCard title="System health" description="Data integrity checks for tenant operations.">
            <div className="space-y-2">
              {healthChecks.map((check) => (
                <div key={`${check.organizationId}-${check.code}`} className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[var(--color-foreground)]">{check.organizationName}</p>
                    <Badge variant={check.severity === "high" ? "danger" : "warning"}>{check.code}</Badge>
                  </div>
                  <p className="mt-1 text-sm text-[var(--color-muted-foreground)]">{check.message}</p>
                </div>
              ))}
              {!loading && healthChecks.length === 0 ? <EmptyState title="Healthy" description="No platform health issues detected." /> : null}
            </div>
          </SectionCard>
        </TabsContent>
      </Tabs>

      <Dialog open={Boolean(reasonAction)} onOpenChange={(open) => { if (!open) closeReasonPrompt(); }}>
        <DialogContent>
          <form onSubmit={submitReasonPrompt} className="space-y-4">
            <DialogHeader>
              <DialogTitle>{reasonAction?.title ?? "Confirm action"}</DialogTitle>
              <DialogDescription>{reasonAction?.description ?? "Enter a reason before continuing."}</DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="controlled-action-reason">Reason</Label>
              <Textarea
                id="controlled-action-reason"
                value={reasonDraft}
                onChange={(event) => {
                  setReasonDraft(event.target.value);
                  if (reasonError) setReasonError("");
                }}
                placeholder="Example: Support ticket #1842, sandbox reset requested by owner"
                disabled={Boolean(busy)}
                autoFocus
                required
              />
              {reasonError ? <p className="text-xs font-medium text-[var(--color-danger-text)]">{reasonError}</p> : null}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={closeReasonPrompt} disabled={Boolean(busy)}>
                Cancel
              </Button>
              <Button type="submit" disabled={Boolean(busy)}>
                {busy ? "Running..." : reasonAction?.confirmLabel ?? "Continue"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Step 1 — Request purge token */}
      <Dialog open={purgeStep?.step === "confirm"} onOpenChange={(open) => { if (!open) closePurge(); }}>
        <DialogContent>
          <form onSubmit={submitPurgeConfirm} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Purge Organization</DialogTitle>
              <DialogDescription>
                This will permanently delete <strong>{purgeStep?.org.name}</strong> and all associated data.
                This action cannot be undone.
              </DialogDescription>
            </DialogHeader>

            <InlineAlert tone="danger">
              <AlertTriangle className="inline h-4 w-4 mr-1 -mt-0.5" />
              All locations, memberships, attendance data, and billing records will be permanently destroyed.
              Audit logs will be anonymized for compliance.
            </InlineAlert>

            <div className="space-y-1.5">
              <Label htmlFor="purge-reason">Reason</Label>
              <Textarea
                id="purge-reason"
                value={purgeReason}
                onChange={(event) => { setPurgeReason(event.target.value); if (purgeError) setPurgeError(""); }}
                placeholder="Example: GDPR deletion request, sandbox cleanup, duplicate org"
                disabled={Boolean(busy)}
                autoFocus
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="purge-confirm-slug">Type organization name to confirm</Label>
              <Input
                id="purge-confirm-slug"
                value={purgeConfirmSlug}
                onChange={(event) => { setPurgeConfirmSlug(event.target.value); if (purgeError) setPurgeError(""); }}
                placeholder={purgeStep?.org.name}
                disabled={Boolean(busy)}
                required
              />
            </div>

            {purgeError ? <p className="text-xs font-medium text-[var(--color-danger-text)]">{purgeError}</p> : null}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={closePurge} disabled={Boolean(busy)}>Cancel</Button>
              <Button
                type="submit"
                disabled={Boolean(busy) || !purgeReason.trim() || purgeConfirmSlug.trim() !== purgeStep?.org.name}
              >
                {busy ? "Requesting..." : "Continue to final confirmation"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Step 2 — Execute purge */}
      <Dialog open={purgeStep?.step === "execute"} onOpenChange={(open) => { if (!open) closePurge(); }}>
        <DialogContent>
          <form onSubmit={submitPurgeExecute} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Confirm Purge Execution</DialogTitle>
              <DialogDescription>
                A purge token has been generated. Type the organization name to permanently delete it.
              </DialogDescription>
            </DialogHeader>

            <InlineAlert tone="danger">
              <AlertTriangle className="inline h-4 w-4 mr-1 -mt-0.5" />
              Final confirmation: <strong>{purgeStep?.org.name}</strong> will be permanently deleted.
              This action cannot be undone.
            </InlineAlert>

            {purgeStep?.expiresAt ? (
              <p className={`text-xs font-medium ${purgeTokenExpired ? "text-[var(--color-danger-text)]" : "text-[var(--color-muted-foreground)]"}`}>
                {purgeTokenExpired ? "Token expired — close and start again" : `Token expires in ${purgeCountdown}`}
              </p>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="purge-execute-slug">Type organization name to confirm</Label>
              <Input
                id="purge-execute-slug"
                value={purgeExecuteSlug}
                onChange={(event) => { setPurgeExecuteSlug(event.target.value); if (purgeError) setPurgeError(""); }}
                placeholder={purgeStep?.org.name}
                disabled={Boolean(busy)}
                required
              />
            </div>

            {purgeError ? <p className="text-xs font-medium text-[var(--color-danger-text)]">{purgeError}</p> : null}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={closePurge} disabled={Boolean(busy)}>Cancel</Button>
              <Button
                type="submit"
                disabled={Boolean(busy) || purgeExecuteSlug.trim() !== purgeStep?.org.name || purgeTokenExpired}
                className="bg-[var(--color-danger)] text-[var(--color-danger-foreground)] hover:bg-[var(--color-danger)]/90"
              >
                <Trash2 className="h-4 w-4" />
                {busy?.startsWith("purge-execute") ? "Deleting..." : "Permanently delete organization"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

    </PageContainer>
  );
}

function SearchBox({ value, onChange, onSearch, placeholder }: { value: string; onChange: (value: string) => void; onSearch: () => void; placeholder: string }) {
  return (
    <div className="flex w-full gap-2 sm:w-[24rem]">
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--color-muted-foreground)]" />
        <Input className="pl-8" value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} />
      </div>
      <Button type="button" variant="outline" size="sm" onClick={onSearch}>Search</Button>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
    </div>
  );
}
