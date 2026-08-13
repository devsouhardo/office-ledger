// src/components/dashboard/superadmin/OrgDetailClient.tsx
"use client";

import { AlertTriangle, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { EmptyState, InlineAlert, PageContainer } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import OrgDetailActionsCard from "./OrgDetailActionsCard";
import OrgDetailBillingCard from "./OrgDetailBillingCard";
import OrgDetailHeader from "./OrgDetailHeader";
import OrgDetailHealthCard from "./OrgDetailHealthCard";
import OrgDetailOperationsCard from "./OrgDetailOperationsCard";
import type {
  AuditLogRow,
  OrgRow,
  PaymentTransactionRow,
  SupportNoteRow,
} from "./org-types";

type ReasonAction = {
  title: string;
  description: string;
  confirmLabel: string;
  run: (reason: string) => Promise<boolean>;
};

export default function OrgDetailClient({ organizationId }: { organizationId: string }) {
  const router = useRouter();
  const [org, setOrg] = useState<OrgRow | null>(null);
  const [notes, setNotes] = useState<SupportNoteRow[]>([]);
  const [audit, setAudit] = useState<AuditLogRow[]>([]);
  const [payments, setPayments] = useState<PaymentTransactionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [errorText, setErrorText] = useState("");
  const [successText, setSuccessText] = useState("");

  const [reasonAction, setReasonAction] = useState<ReasonAction | null>(null);
  const [reasonDraft, setReasonDraft] = useState("");
  const [reasonError, setReasonError] = useState("");

  const [purgeStep, setPurgeStep] = useState<"confirm" | "execute" | null>(null);
  const [purgeReason, setPurgeReason] = useState("");
  const [purgeConfirmSlug, setPurgeConfirmSlug] = useState("");
  const [purgeExecuteSlug, setPurgeExecuteSlug] = useState("");
  const [purgeToken, setPurgeToken] = useState<string | undefined>();
  const [purgeExpiresAt, setPurgeExpiresAt] = useState<number | undefined>();
  const [purgeError, setPurgeError] = useState("");
  const [purgeCountdown, setPurgeCountdown] = useState("");
  const [purgeTokenExpired, setPurgeTokenExpired] = useState(false);

  const successTimeoutRef = useRef<number | undefined>(undefined);
  const showSuccess = (message: string) => {
    if (successTimeoutRef.current) window.clearTimeout(successTimeoutRef.current);
    setSuccessText(message);
    successTimeoutRef.current = window.setTimeout(() => setSuccessText(""), 2800);
  };
  useEffect(() => {
    return () => {
      if (successTimeoutRef.current) window.clearTimeout(successTimeoutRef.current);
    };
  }, []);

  // Guards against overlapping load() calls (mount + refresh + post-action reloads) and
  // against setting state after unmount: only the most recent call's response is applied.
  const loadRequestRef = useRef(0);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const load = async () => {
    const requestId = ++loadRequestRef.current;
    setLoading(true);
    setErrorText("");
    try {
      const response = await fetch(`/api/superadmin/organizations/${organizationId}`, {
        cache: "no-store",
      });
      const data = await response.json().catch(() => null);
      if (!mountedRef.current || requestId !== loadRequestRef.current) return;
      if (!response.ok) {
        if (response.status === 404) setOrg(null);
        throw new Error(data?.error || "Failed to load organization.");
      }
      setOrg(data.organization);
      setNotes(data.notes ?? []);
      setAudit(data.audit ?? []);
      setPayments(data.payments ?? []);
    } catch (error) {
      if (!mountedRef.current || requestId !== loadRequestRef.current) return;
      setErrorText(error instanceof Error ? error.message : "Failed to load organization.");
    } finally {
      if (mountedRef.current && requestId === loadRequestRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [organizationId]);

  useEffect(() => {
    if (!purgeExpiresAt || purgeStep !== "execute") {
      setPurgeCountdown("");
      setPurgeTokenExpired(false);
      return;
    }
    const tick = () => {
      const remaining = Math.max(0, purgeExpiresAt - Date.now());
      if (remaining <= 0) {
        setPurgeCountdown("0:00");
        setPurgeTokenExpired(true);
        return;
      }
      setPurgeTokenExpired(false);
      const minutes = Math.floor(remaining / 60000);
      const seconds = Math.floor((remaining % 60000) / 1000);
      setPurgeCountdown(`${minutes}:${String(seconds).padStart(2, "0")}`);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [purgeExpiresAt, purgeStep]);

  const resetPurgeState = () => {
    setPurgeStep(null);
    setPurgeReason("");
    setPurgeConfirmSlug("");
    setPurgeExecuteSlug("");
    setPurgeToken(undefined);
    setPurgeExpiresAt(undefined);
    setPurgeError("");
    setPurgeCountdown("");
    setPurgeTokenExpired(false);
  };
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

  const executeOrgAction = async (
    action: string,
    actionReason: string,
    patch: Record<string, unknown> = {},
  ) => {
    setBusy(`org:${action}`);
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
      await load();
      return true;
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "Organization action failed.");
      return false;
    } finally {
      setBusy("");
    }
  };

  const executeBillingAction = async (
    action: string,
    actionReason: string,
    patch: Record<string, unknown> = {},
  ) => {
    setBusy(`billing:${action}`);
    setErrorText("");
    try {
      const response = await fetch("/api/superadmin/billing/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationId, action, reason: actionReason, ...patch }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Billing action failed.");
      showSuccess("Billing action completed.");
      await load();
      return true;
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "Billing action failed.");
      return false;
    } finally {
      setBusy("");
    }
  };

  const requestOrgAction = (action: string, label: string, patch: Record<string, unknown> = {}) => {
    openReasonPrompt({
      title: label,
      description:
        "Record why this platform operation is being performed. The reason will be stored in the audit trail.",
      confirmLabel: label,
      run: (actionReason) => executeOrgAction(action, actionReason, patch),
    });
  };

  const requestBillingAction = (
    action: string,
    label: string,
    patch: Record<string, unknown> = {},
  ) => {
    openReasonPrompt({
      title: label,
      description:
        "Record why this billing override is being performed. The reason will be stored in the audit trail.",
      confirmLabel: label,
      run: (actionReason) => executeBillingAction(action, actionReason, patch),
    });
  };

  const addSupportNote = async (note: string) => {
    setBusy("support-note");
    setErrorText("");
    try {
      const response = await fetch(`/api/superadmin/organizations/${organizationId}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Failed to add support note.");
      showSuccess("Support note added.");
      await load();
      return true;
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "Failed to add support note.");
      return false;
    } finally {
      setBusy("");
    }
  };

  const closePurge = () => {
    if (busy.startsWith("purge-")) return;
    resetPurgeState();
  };

  const submitPurgeConfirm = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!org || purgeStep !== "confirm") return;
    const reason = purgeReason.trim();
    const slug = purgeConfirmSlug.trim();
    if (!reason) {
      setPurgeError("Enter a reason before continuing.");
      return;
    }
    if (slug !== org.name) {
      setPurgeError(`Type the exact organization name: "${org.name}"`);
      return;
    }
    setPurgeError("");
    setBusy("purge-confirm");
    try {
      const response = await fetch(`/api/superadmin/organizations/${org.id}/purge-confirm`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmationSlug: slug, reason }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Purge confirmation failed.");
      if (!data?.confirmationToken || !data?.expiresAt)
        throw new Error("Invalid confirmation response from server.");
      setPurgeToken(data.confirmationToken);
      setPurgeExpiresAt(data.expiresAt);
      setPurgeStep("execute");
      setPurgeExecuteSlug("");
    } catch (error) {
      setPurgeError(error instanceof Error ? error.message : "Purge confirmation failed.");
    } finally {
      setBusy("");
    }
  };

  const submitPurgeExecute = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!org || purgeStep !== "execute" || !purgeToken) return;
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
    if (slug !== org.name) {
      setPurgeError(`Type the exact organization name: "${org.name}"`);
      return;
    }
    setPurgeError("");
    setBusy("purge-execute");
    try {
      const response = await fetch(`/api/superadmin/organizations/${org.id}`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmationToken: purgeToken, reason }),
      });
      const data = (await response.json().catch(() => null)) as {
        error?: string;
        organizationName?: string;
      } | null;
      if (!response.ok) throw new Error(data?.error || "Purge execution failed.");
      resetPurgeState();
      showSuccess(
        `Organization "${data?.organizationName ?? org.name}" has been permanently deleted.`,
      );
      router.push("/superadmin/organizations");
    } catch (error) {
      setPurgeError(error instanceof Error ? error.message : "Purge execution failed.");
    } finally {
      setBusy("");
    }
  };

  if (loading && !org) {
    return (
      <PageContainer variant="wide">
        <Skeleton className="h-28 w-full rounded-2xl" />
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-64 w-full rounded-xl" />
          ))}
        </div>
      </PageContainer>
    );
  }

  if (!org) {
    return (
      <PageContainer variant="wide">
        {errorText ? (
          <div className="rounded-lg border border-[var(--color-danger-border)] bg-[var(--color-danger-muted)] px-4 py-3 text-sm text-[var(--color-danger-text)]">
            {errorText}
          </div>
        ) : null}
        <EmptyState
          title="Organization not found"
          description="It may have been purged or the id is invalid."
        />
        <Button
          className="mt-4"
          variant="outline"
          onClick={() => router.push("/superadmin/organizations")}
        >
          Back to directory
        </Button>
      </PageContainer>
    );
  }

  const isBusy = Boolean(busy);

  return (
    <PageContainer variant="wide">
      <OrgDetailHeader org={org} loading={loading} onRefresh={() => void load()} />

      {errorText ? (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--color-danger-border)] bg-[var(--color-danger-muted)] px-4 py-3 text-sm text-[var(--color-danger-text)]">
          <span>{errorText}</span>
          <Button variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
            Retry
          </Button>
        </div>
      ) : null}
      {successText ? (
        <div className="rounded-lg border border-[var(--color-success-border)] bg-[var(--color-success-muted)] px-4 py-3 text-sm text-[var(--color-success-text)]">
          {successText}
        </div>
      ) : null}

      <div className="mt-1 grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <div className="flex flex-col gap-5">
          <OrgDetailBillingCard
            org={org}
            payments={payments}
            busy={isBusy}
            onBillingAction={requestBillingAction}
          />
          <OrgDetailHealthCard org={org} />
          <OrgDetailActionsCard
            org={org}
            busy={isBusy}
            onSuspend={() => requestOrgAction("suspend", "Suspend organization")}
            onReactivate={() => requestOrgAction("reactivate", "Reactivate organization")}
            onPurge={() => {
              setPurgeStep("confirm");
              setPurgeReason("");
              setPurgeConfirmSlug("");
              setPurgeExecuteSlug("");
              setPurgeError("");
            }}
          />
        </div>
        <OrgDetailOperationsCard
          org={org}
          notes={notes}
          audit={audit}
          busy={isBusy}
          onAddSupportNote={addSupportNote}
          onSaveOrgNote={(note) =>
            requestOrgAction("update_internal_note", "Save organization note", { note, tags: [] })
          }
        />
      </div>

      <Dialog
        open={Boolean(reasonAction)}
        onOpenChange={(open) => {
          if (!open) closeReasonPrompt();
        }}
      >
        <DialogContent>
          <form
            onSubmit={async (event) => {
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
            }}
            className="space-y-4"
          >
            <DialogHeader>
              <DialogTitle>{reasonAction?.title ?? "Confirm action"}</DialogTitle>
              <DialogDescription>
                {reasonAction?.description ?? "Enter a reason before continuing."}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="org-detail-reason">Reason</Label>
              <Textarea
                id="org-detail-reason"
                value={reasonDraft}
                onChange={(event) => {
                  setReasonDraft(event.target.value);
                  if (reasonError) setReasonError("");
                }}
                disabled={isBusy}
                autoFocus
                required
              />
              {reasonError ? (
                <p className="text-xs font-medium text-[var(--color-danger-text)]">{reasonError}</p>
              ) : null}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={closeReasonPrompt} disabled={isBusy}>
                Cancel
              </Button>
              <Button type="submit" disabled={isBusy}>
                {busy ? "Running..." : (reasonAction?.confirmLabel ?? "Continue")}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={purgeStep === "confirm"}
        onOpenChange={(open) => {
          if (!open) closePurge();
        }}
      >
        <DialogContent>
          <form onSubmit={submitPurgeConfirm} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Purge Organization</DialogTitle>
              <DialogDescription>
                This will permanently delete <strong>{org.name}</strong> and all associated data.
              </DialogDescription>
            </DialogHeader>
            <InlineAlert tone="danger">
              <AlertTriangle className="mr-1 inline h-4 w-4 -mt-0.5" />
              All locations, memberships, attendance data, and billing records will be permanently
              destroyed.
            </InlineAlert>
            <div className="space-y-1.5">
              <Label htmlFor="detail-purge-reason">Reason</Label>
              <Textarea
                id="detail-purge-reason"
                value={purgeReason}
                onChange={(event) => {
                  setPurgeReason(event.target.value);
                  if (purgeError) setPurgeError("");
                }}
                disabled={isBusy}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="detail-purge-confirm-slug">Type organization name to confirm</Label>
              <Input
                id="detail-purge-confirm-slug"
                value={purgeConfirmSlug}
                onChange={(event) => {
                  setPurgeConfirmSlug(event.target.value);
                  if (purgeError) setPurgeError("");
                }}
                placeholder={org.name}
                disabled={isBusy}
                required
              />
            </div>
            {purgeError ? (
              <p className="text-xs font-medium text-[var(--color-danger-text)]">{purgeError}</p>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={closePurge} disabled={isBusy}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isBusy || !purgeReason.trim() || purgeConfirmSlug.trim() !== org.name}
              >
                {busy === "purge-confirm" ? "Requesting..." : "Continue to final confirmation"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={purgeStep === "execute"}
        onOpenChange={(open) => {
          if (!open) closePurge();
        }}
      >
        <DialogContent>
          <form onSubmit={submitPurgeExecute} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Confirm Purge Execution</DialogTitle>
              <DialogDescription>
                Type the organization name to permanently delete it.
              </DialogDescription>
            </DialogHeader>
            <InlineAlert tone="danger">
              <AlertTriangle className="mr-1 inline h-4 w-4 -mt-0.5" />
              Final confirmation: <strong>{org.name}</strong> will be permanently deleted.
            </InlineAlert>
            {purgeExpiresAt ? (
              <p
                className={`text-xs font-medium ${purgeTokenExpired ? "text-[var(--color-danger-text)]" : "text-[var(--color-muted-foreground)]"}`}
              >
                {purgeTokenExpired
                  ? "Token expired — close and start again"
                  : `Token expires in ${purgeCountdown}`}
              </p>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="detail-purge-execute-slug">Type organization name to confirm</Label>
              <Input
                id="detail-purge-execute-slug"
                value={purgeExecuteSlug}
                onChange={(event) => {
                  setPurgeExecuteSlug(event.target.value);
                  if (purgeError) setPurgeError("");
                }}
                placeholder={org.name}
                disabled={isBusy}
                required
              />
            </div>
            {purgeError ? (
              <p className="text-xs font-medium text-[var(--color-danger-text)]">{purgeError}</p>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={closePurge} disabled={isBusy}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isBusy || purgeExecuteSlug.trim() !== org.name || purgeTokenExpired}
                className="bg-[var(--color-danger)] text-[var(--color-danger-foreground)] hover:bg-[var(--color-danger)]/90"
              >
                <Trash2 className="h-4 w-4" />
                {busy === "purge-execute" ? "Deleting..." : "Permanently delete organization"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
