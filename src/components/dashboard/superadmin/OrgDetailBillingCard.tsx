// src/components/dashboard/superadmin/OrgDetailBillingCard.tsx
"use client";

import { CreditCard } from "lucide-react";
import { SectionCard } from "@/components/app/ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate, formatMoney, type OrgRow, statusVariant } from "./org-types";

export default function OrgDetailBillingCard({
  org,
  busy,
  onBillingAction,
}: {
  org: OrgRow;
  busy: boolean;
  onBillingAction: (action: string, label: string) => void;
}) {
  const sub = org.subscription;
  const plan = sub.plan;

  return (
    <SectionCard
      className="min-w-0 overflow-hidden"
      icon={CreditCard}
      title="Billing & Subscriptions"
      description="Plan, period, and controlled billing overrides."
    >
      <div className="space-y-3 text-sm">
        <div className="flex items-baseline justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold text-[var(--color-foreground)]">
              {plan?.name ?? "No plan"}
            </p>
            <p className="text-xs text-[var(--color-muted-foreground)]">
              {formatMoney(plan?.amount, plan?.currency)}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap justify-end gap-1.5">
            <Badge variant={statusVariant(sub.effectiveStatus)}>{sub.effectiveStatus}</Badge>
            {sub.inGrace ? <Badge variant="warning">Grace</Badge> : null}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-x-4 gap-y-1 border-t border-[var(--color-border)] pt-3">
          <span className="text-xs text-[var(--color-muted-foreground)]">Period end</span>
          <span className="text-right font-medium text-[var(--color-foreground)]">
            {formatDate(sub.currentPeriodEnd)}
          </span>
          <span className="text-xs text-[var(--color-muted-foreground)]">Grace ends</span>
          <span className="text-right font-medium text-[var(--color-foreground)]">
            {formatDate(sub.graceEndsAt)}
          </span>
        </div>

        <div className="flex flex-wrap gap-2 border-t border-[var(--color-border)] pt-3">
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => onBillingAction("comp_month", "Comp 1 month")}
          >
            Comp 1 month
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => onBillingAction("cancel", "Cancel subscription")}
          >
            Cancel
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => onBillingAction("test_reset", "Reset test subscription")}
          >
            Test reset
          </Button>
        </div>
      </div>
    </SectionCard>
  );
}
