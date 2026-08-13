// src/components/dashboard/SuperadminManagerConsole.tsx
"use client";

import { Activity, AlertTriangle, Building2, CreditCard, RefreshCw, UsersRound } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PageContainer, PageHeader, SectionCard, StatCard } from "@/components/app/ui";
import { getJson } from "@/components/dashboard/superadmin/org-types";
import { Button } from "@/components/ui/button";

export default function SuperadminManagerConsole() {
  const [overview, setOverview] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [errorText, setErrorText] = useState("");

  const loadAll = async () => {
    setLoading(true);
    setErrorText("");
    try {
      const overviewData = await getJson<{ metrics: Record<string, number> }>(
        "/api/superadmin/overview",
      );
      setOverview(overviewData.metrics ?? {});
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "Failed to load superadmin console.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  return (
    <PageContainer variant="wide">
      <PageHeader
        eyebrow="Superadmin"
        title="Platform Operations"
        description="Monitor platform metrics and open the organization directory for tenant lifecycle work."
        actions={
          <Button variant="outline" size="sm" onClick={() => void loadAll()} disabled={loading}>
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        }
      />

      {errorText ? (
        <div className="rounded-lg border border-[var(--color-danger-border)] bg-[var(--color-danger-muted)] px-4 py-3 text-sm text-[var(--color-danger-text)]">
          {errorText}
        </div>
      ) : null}

      <div className="space-y-5">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <StatCard
            label="Organizations"
            value={String(overview.organizations ?? 0)}
            icon={Building2}
            tone="brand"
          />
          <StatCard
            label="Active subs"
            value={String(overview.subscriptionsActive ?? 0)}
            icon={CreditCard}
            tone="success"
          />
          <StatCard
            label="Grace / expired"
            value={`${overview.subscriptionsGrace ?? 0} / ${overview.subscriptionsExpired ?? 0}`}
            icon={Activity}
            tone="amber"
          />
          <StatCard
            label="Payments needing attention"
            value={String(overview.failedPayments ?? 0)}
            icon={AlertTriangle}
            tone="amber"
          />
        </div>
        <SectionCard
          title="Organization directory"
          description="Browse tenants, provision workspaces, and manage billing, health, and lifecycle actions per organization."
          action={
            <Button asChild>
              <Link href="/superadmin/organizations">
                <UsersRound className="h-4 w-4" />
                Open directory
              </Link>
            </Button>
          }
        >
          <p className="text-sm text-[var(--color-muted-foreground)]">
            Billing overrides, audit history, and platform status live on each organization&apos;s
            detail page.
          </p>
        </SectionCard>
      </div>
    </PageContainer>
  );
}
