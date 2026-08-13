// src/components/dashboard/superadmin/OrgDetailBillingCard.tsx
"use client";

import { CreditCard } from "lucide-react";
import { SectionCard } from "@/components/app/ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  formatDate,
  formatMoney,
  type OrgRow,
  type PaymentTransactionRow,
  statusVariant,
} from "./org-types";

export default function OrgDetailBillingCard({
  org,
  payments,
  busy,
  onBillingAction,
}: {
  org: OrgRow;
  payments: PaymentTransactionRow[];
  busy: boolean;
  onBillingAction: (
    action: string,
    label: string,
    patch?: Record<string, unknown>,
  ) => void;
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

        <div className="space-y-2 border-t border-[var(--color-border)] pt-3">
          <p className="text-xs font-medium text-[var(--color-muted-foreground)]">
            Recent payments
          </p>
          {payments.length === 0 ? (
            <p className="text-xs text-[var(--color-muted-foreground)]">No payment transactions.</p>
          ) : (
            payments.map((payment) => (
              <div key={payment.id} className="rounded-md border border-[var(--color-border)] p-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-xs">{payment.tran_id}</span>
                  <Badge variant={statusVariant(payment.status)}>{payment.status}</Badge>
                </div>
                <p className="mt-1 text-xs text-[var(--color-muted-foreground)]">
                  {formatMoney(payment.amount, payment.currency)} · {formatDate(payment.created_at)}
                </p>
                {payment.failure_reason ? (
                  <p className="mt-1 text-xs text-[var(--color-danger-text)]">
                    {payment.failure_reason}
                  </p>
                ) : null}
                {payment.status === "risk_hold" ? (
                  <Button
                    className="mt-2"
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      onBillingAction(
                        "revalidate_risk_hold",
                        "Re-validate and activate payment",
                        { transactionId: payment.id },
                      )
                    }
                  >
                    Re-validate &amp; activate
                  </Button>
                ) : null}
              </div>
            ))
          )}
        </div>
      </div>
    </SectionCard>
  );
}
