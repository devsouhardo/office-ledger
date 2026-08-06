"use client";

import { CreditCard, ExternalLink, ReceiptText, ShieldCheck, WalletCards } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  PageContainer,
  PageHeader,
  RoleLoadingState,
  SectionCard,
  StatCard,
} from "@/components/app/ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useAppSession as useSession } from "@/lib/use-app-session";
import { cn } from "@/lib/utils";
import { useWorkspaceStore } from "@/lib/workspace-store";

type BillingPlan = {
  id: string;
  code: string;
  name: string;
  description: string;
  amount: number;
  currency: string;
  interval: "minute" | "day" | "month" | "year";
  intervalCount: number;
  intervalUnit: "minute" | "day" | "month" | "year";
  gracePeriodSeconds: number;
  reminderBeforeSeconds: number;
};

type BillingSubscription = {
  id?: string;
  status: "inactive" | "active" | "past_due" | "cancelled";
  effectiveStatus: "inactive" | "active" | "grace" | "expired" | "past_due" | "cancelled";
  isActive: boolean;
  canCheckout: boolean;
  inGrace: boolean;
  gracePeriodDays: number;
  gracePeriodSeconds: number;
  graceEndsAt: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  latestTransactionId: string | null;
  plan: BillingPlan | null;
};

type BillingTransaction = {
  id: string;
  tranId: string;
  amount: number;
  currency: string;
  status: string;
  createdAt: string;
  validatedAt: string | null;
  failureReason: string | null;
};

type BillingResponse = {
  plans: BillingPlan[];
  plan: BillingPlan;
  subscription: BillingSubscription;
  latestTransaction: BillingTransaction | null;
  easyCheckoutScript: string;
};

function formatMoney(amount?: number, currency = "BDT") {
  return `${currency} ${Number(amount ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDate(value: string | null | undefined, timeZone: string) {
  if (!value) return "Not set";
  return new Date(value).toLocaleString("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatDuration(seconds?: number) {
  const totalSeconds = Number(seconds ?? 0);
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return "none";
  if (totalSeconds < 3600) return `${Math.round(totalSeconds / 60)} min`;
  if (totalSeconds < 86400) return `${Math.round(totalSeconds / 3600)} hr`;
  return `${Math.round(totalSeconds / 86400)} day${Math.round(totalSeconds / 86400) === 1 ? "" : "s"}`;
}

function formatPlanInterval(plan?: BillingPlan | null) {
  if (!plan) return "month";
  const unit = plan.intervalUnit ?? plan.interval;
  const count = plan.intervalCount ?? 1;
  return count === 1 ? unit : `${count} ${unit}s`;
}

function statusTone(status?: string) {
  if (status === "active" || status === "valid" || status === "validated") return "success";
  if (status === "pending" || status === "initiated" || status === "grace") return "amber";
  if (
    status === "failed" ||
    status === "cancelled" ||
    status === "mismatched" ||
    status === "expired"
  )
    return "rose";
  return "slate";
}

export default function BillingPage() {
  const { data: session, status: sessionStatus } = useSession();
  const { snapshot } = useWorkspaceStore();
  const officeTimezone = snapshot.office.timezone || "Asia/Dhaka";
  const router = useRouter();
  const searchParams = useSearchParams();
  const [billing, setBilling] = useState<BillingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [siteOrigin, setSiteOrigin] = useState("");
  const [checkoutOrder, setCheckoutOrder] = useState("");
  const [selectedPlanCode, setSelectedPlanCode] = useState("");

  const isOwner = Boolean(
    session?.user?.isSupermanager || session?.user?.systemRole === "superadmin",
  );
  const paymentResult = searchParams.get("payment");
  const paymentReason = searchParams.get("reason");
  const paymentRequired = searchParams.get("required") === "1";

  const availablePlans = useMemo(() => {
    if (!billing) return [];
    return Array.isArray(billing.plans) && billing.plans.length > 0
      ? billing.plans
      : billing.plan
        ? [billing.plan]
        : [];
  }, [billing]);

  const selectedPlan = useMemo(() => {
    if (!billing) return null;
    return (
      availablePlans.find((item) => item.code === selectedPlanCode) ??
      billing.plan ??
      availablePlans[0] ??
      null
    );
  }, [availablePlans, billing, selectedPlanCode]);
  const checkoutPostData = useMemo(
    () =>
      JSON.stringify({ planCode: selectedPlan?.code ?? billing?.plan.code ?? "workspace_monthly" }),
    [billing?.plan.code, selectedPlan?.code],
  );

  useEffect(() => {
    setSiteOrigin(window.location.origin);
    setCheckoutOrder(
      (current) =>
        current || `OL-EASY-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
    );
  }, []);

  useEffect(() => {
    if (sessionStatus !== "authenticated" || isOwner) return;
    const role = session?.user?.effectiveRole ?? session?.user?.role;
    router.replace(
      role === "employee"
        ? "/employee-dashboard"
        : role === "superadmin"
          ? "/superadmin"
          : "/manager-dashboard",
    );
  }, [isOwner, router, session?.user?.effectiveRole, session?.user?.role, sessionStatus]);

  const loadBilling = async (cancelledRef?: { cancelled: boolean }) => {
    setLoading(true);
    setErrorText("");
    try {
      const response = await fetch("/api/billing/subscription", { cache: "no-store" });
      const data = await response.json().catch(() => null);
      if (cancelledRef?.cancelled) return;
      if (!response.ok) throw new Error(data?.error || "Failed to load billing status.");
      setBilling(data);
      setSelectedPlanCode((current) => current || data?.plan?.code || data?.plans?.[0]?.code || "");
    } catch (error) {
      if (cancelledRef?.cancelled) return;
      setErrorText(error instanceof Error ? error.message : "Failed to load billing status.");
    } finally {
      if (!cancelledRef?.cancelled) setLoading(false);
    }
  };

  useEffect(() => {
    if (sessionStatus !== "authenticated") return;
    const cancelledRef = { cancelled: false };
    void loadBilling(cancelledRef);
    return () => {
      cancelledRef.cancelled = true;
    };
  }, [sessionStatus]);

  useEffect(() => {
    if (
      !billing?.easyCheckoutScript ||
      !isOwner ||
      !billing.subscription.canCheckout ||
      !siteOrigin ||
      !checkoutOrder
    )
      return;
    const script = document.createElement("script");
    script.src = `${billing.easyCheckoutScript}?v=${Date.now()}`;
    script.async = true;
    document.body.appendChild(script);
    return () => {
      script.remove();
    };
  }, [
    billing?.easyCheckoutScript,
    billing?.subscription.canCheckout,
    checkoutOrder,
    isOwner,
    siteOrigin,
  ]);

  const startHostedCheckout = async () => {
    setStarting(true);
    setErrorText("");
    try {
      const response = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planCode: selectedPlan?.code ?? billing?.plan.code ?? "workspace_monthly",
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.data) throw new Error(data?.error || "Failed to start checkout.");
      window.location.href = data.data;
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "Failed to start checkout.");
    } finally {
      setStarting(false);
    }
  };

  if (sessionStatus === "loading") {
    return (
      <RoleLoadingState title="Loading billing" description="Checking your workspace access." />
    );
  }

  const plan = selectedPlan ?? billing?.plan;
  const subscription = billing?.subscription;
  const latest = billing?.latestTransaction;
  const active = Boolean(subscription?.isActive);
  const canCheckout = subscription?.canCheckout ?? true;
  const statusLabel = subscription?.effectiveStatus ?? subscription?.status ?? "inactive";
  const renewalLabel =
    subscription?.effectiveStatus === "expired"
      ? "Expired"
      : subscription?.inGrace
        ? formatDate(subscription.graceEndsAt, officeTimezone)
        : formatDate(subscription?.currentPeriodEnd, officeTimezone);
  const easyCheckoutAttrs = {
    token: "office-ledger",
    postdata: checkoutPostData,
    order: checkoutOrder,
    endpoint: `${siteOrigin}/api/billing/checkout`,
  } as Record<string, string>;
  const easyCheckoutReady = Boolean(billing && siteOrigin && checkoutOrder);

  if (sessionStatus === "authenticated" && !isOwner) {
    return (
      <RoleLoadingState
        title="Leaving billing"
        description="Billing is only available to the organization owner."
      />
    );
  }

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Billing"
        title="Workspace Billing"
        description="Manage the SSLCommerz subscription payment for this organization."
      />

      {!isOwner && (
        <div className="rounded-lg border border-[var(--color-warning-border)] bg-[var(--color-warning-muted)] px-4 py-3 text-sm text-[var(--color-warning-text)]">
          Only the organization owner can start a workspace subscription payment.
        </div>
      )}

      {isOwner && paymentRequired && !billing?.subscription?.isActive && (
        <div className="rounded-lg border border-[var(--color-info-border)] bg-[var(--color-info-surface)] px-4 py-3 text-sm text-[var(--color-info-text)]">
          Complete the workspace subscription to unlock dashboard modules for your organization.
        </div>
      )}

      {paymentResult && (
        <div
          className={cn(
            "rounded-lg border px-4 py-3 text-sm",
            paymentResult === "success"
              ? "border-[var(--color-success-border)] bg-[var(--color-success-muted)] text-[var(--color-success-text)]"
              : paymentResult === "review"
                ? "border-[var(--color-info-border)] bg-[var(--color-info-surface)] text-[var(--color-info-text)]"
                : "border-[var(--color-warning-border)] bg-[var(--color-warning-muted)] text-[var(--color-warning-text)]",
          )}
        >
          {paymentResult === "success"
            ? "Payment validated successfully. Your subscription status has been refreshed."
            : paymentResult === "review"
              ? `Payment under review${paymentReason ? ` - ${paymentReason}` : ""}. Access will be enabled shortly.`
              : `Payment status: ${paymentResult}${paymentReason ? ` - ${paymentReason}` : ""}`}
        </div>
      )}

      {errorText && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--color-danger-border)] bg-[var(--color-danger-muted)] px-4 py-3 text-sm text-[var(--color-danger-text)]">
          <span>{errorText}</span>
          <Button variant="outline" size="sm" onClick={() => void loadBilling()} disabled={loading}>
            Retry
          </Button>
        </div>
      )}

      {loading ? (
        <RoleLoadingState
          title="Loading billing"
          description="Fetching subscription and latest payment state."
        />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Subscription"
              value={statusLabel}
              icon={ShieldCheck}
              tone={statusTone(statusLabel)}
            />
            <StatCard
              label="Plan"
              value={plan?.name ?? "Not set"}
              icon={WalletCards}
              tone="brand"
            />
            <StatCard
              label="Price"
              value={formatMoney(plan?.amount, plan?.currency)}
              icon={CreditCard}
              tone="sky"
            />
            <StatCard
              label={subscription?.inGrace ? "Grace ends" : "Renews"}
              value={renewalLabel}
              icon={ReceiptText}
              tone={active ? "success" : "slate"}
            />
          </div>

          <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
            <SectionCard
              title="Workspace subscription"
              description="Payments are validated server-side before subscription status changes."
            >
              <div className="space-y-4">
                <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/25 p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <p className="text-base font-semibold text-[var(--color-foreground)]">
                        {plan?.name ?? "Workspace Monthly"}
                      </p>
                      <p className="mt-1 text-sm text-[var(--color-muted-foreground)]">
                        {plan?.description ?? "Monthly Office Ledger workspace subscription."}
                      </p>
                    </div>
                    <Badge variant={active ? "default" : "outline"}>{statusLabel}</Badge>
                  </div>
                  <p className="mt-4 text-3xl font-bold tracking-tight text-[var(--color-primary-text)]">
                    {formatMoney(plan?.amount, plan?.currency)}
                    <span className="ml-1 text-sm font-medium text-[var(--color-muted-foreground)]">
                      /{formatPlanInterval(plan)}
                    </span>
                  </p>
                  <p className="mt-2 text-xs text-[var(--color-muted-foreground)]">
                    Reminder {formatDuration(plan?.reminderBeforeSeconds)} before expiry · Grace{" "}
                    {formatDuration(plan?.gracePeriodSeconds)}
                  </p>
                </div>

                {isOwner && canCheckout && availablePlans.length ? (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="billing-plan"
                      className="text-sm font-medium text-[var(--color-foreground)]"
                    >
                      Choose plan
                    </label>
                    <select
                      id="billing-plan"
                      className="h-10 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-card)] px-3 text-sm text-[var(--color-foreground)] outline-none transition focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/20"
                      value={selectedPlanCode}
                      onChange={(event) => setSelectedPlanCode(event.target.value)}
                    >
                      {availablePlans.map((item) => (
                        <option key={item.id} value={item.code}>
                          {item.name} - {formatMoney(item.amount, item.currency)} /{" "}
                          {formatPlanInterval(item)}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}

                {isOwner &&
                  active &&
                  (subscription?.inGrace ? (
                    <div className="rounded-lg border border-[var(--color-warning-border)] bg-[var(--color-warning-muted)] px-4 py-3 text-sm text-[var(--color-warning-text)]">
                      The paid period has ended. Your workspace is in a{" "}
                      {formatDuration(subscription.gracePeriodSeconds)} grace period until{" "}
                      {formatDate(subscription.graceEndsAt, officeTimezone)}. Renew now to avoid
                      lockout.
                    </div>
                  ) : (
                    <div className="rounded-lg border border-[var(--color-success-border)] bg-[var(--color-success-muted)] px-4 py-3 text-sm text-[var(--color-success-text)]">
                      This workspace subscription is active. Checkout is disabled until renewal is
                      available.
                    </div>
                  ))}

                {isOwner && canCheckout && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      id="sslczPayBtn"
                      className="inline-flex h-9 items-center justify-center rounded-md bg-[var(--color-primary)] px-4 text-sm font-medium text-white shadow-sm transition hover:bg-[var(--color-primary)]/90 disabled:pointer-events-none disabled:opacity-50"
                      disabled={!easyCheckoutReady}
                      {...easyCheckoutAttrs}
                    >
                      Pay with Easy Checkout
                    </button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={startHostedCheckout}
                      disabled={starting || !billing}
                    >
                      <ExternalLink className="mr-2 h-4 w-4" />
                      {starting ? "Opening..." : "Open hosted checkout"}
                    </Button>
                  </div>
                )}
              </div>
            </SectionCard>

            <SectionCard
              title="Latest transaction"
              description="Most recent local SSLCommerz transaction record for this organization."
            >
              {latest ? (
                <Card>
                  <CardContent className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-[var(--color-foreground)]">
                          {latest.tranId}
                        </p>
                        <p className="text-xs text-[var(--color-muted-foreground)]">
                          {formatDate(latest.createdAt, officeTimezone)}
                        </p>
                      </div>
                      <Badge variant="outline">{latest.status}</Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <p className="text-xs text-[var(--color-muted-foreground)]">Amount</p>
                        <p className="font-medium text-[var(--color-foreground)]">
                          {formatMoney(latest.amount, latest.currency)}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs text-[var(--color-muted-foreground)]">Validated</p>
                        <p className="font-medium text-[var(--color-foreground)]">
                          {formatDate(latest.validatedAt, officeTimezone)}
                        </p>
                      </div>
                    </div>
                    {latest.failureReason && (
                      <p className="rounded-md bg-[var(--color-danger-muted)] px-3 py-2 text-xs text-[var(--color-danger-text)]">
                        {latest.failureReason}
                      </p>
                    )}
                  </CardContent>
                </Card>
              ) : (
                <div className="rounded-lg border border-dashed border-[var(--color-border)] bg-[var(--color-muted)]/20 px-4 py-6 text-center text-sm text-[var(--color-muted-foreground)]">
                  No payment transaction has been started yet.
                </div>
              )}
            </SectionCard>
          </div>
        </>
      )}
    </PageContainer>
  );
}
