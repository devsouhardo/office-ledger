"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Activity, Building2, CreditCard, HeartPulse, RefreshCw, Search } from "lucide-react";
import { PageContainer, PageHeader, SectionCard, StatCard, EmptyState } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { statusVariant, formatDate, formatMoney, getJson, type OrgRow } from "@/components/dashboard/superadmin/org-types";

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

export type SuperadminConsoleSection = "overview" | "organizations" | "billing" | "audit" | "health";

type ReasonAction = {
  title: string;
  description: string;
  confirmLabel: string;
  run: (reason: string) => Promise<boolean>;
};

export default function SuperadminManagerConsole({ section = "overview" }: { section?: SuperadminConsoleSection }) {
  const [overview, setOverview] = useState<Record<string, number>>({});
  const [organizations, setOrganizations] = useState<OrgRow[]>([]);
  const [billingRows, setBillingRows] = useState<BillingRow[]>([]);
  const [auditRows, setAuditRows] = useState<AuditRow[]>([]);
  const [healthChecks, setHealthChecks] = useState<HealthCheck[]>([]);
  const [billingSearch, setBillingSearch] = useState("");
  const [auditSearch, setAuditSearch] = useState("");
  const [reasonAction, setReasonAction] = useState<ReasonAction | null>(null);
  const [reasonDraft, setReasonDraft] = useState("");
  const [reasonError, setReasonError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [errorText, setErrorText] = useState("");
  const [successText, setSuccessText] = useState("");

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
        getJson<{ organizations: OrgRow[] }>("/api/superadmin/organizations?pageSize=50"),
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
            description="Organization management moved to a dedicated directory with detail dashboards."
          >
            <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-[var(--color-muted-foreground)]">
                Browse tenants as profile cards, then open a detail page for billing, operations, health, and lifecycle actions.
              </p>
              <Button asChild>
                <Link href="/superadmin/organizations">Open organization directory</Link>
              </Button>
            </div>
          </SectionCard>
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
