// src/components/dashboard/superadmin/OrgProvisionCard.tsx
"use client";

import { Rocket, ServerCog } from "lucide-react";
import { useState } from "react";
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
import type { OrgRow } from "./org-types";

type ProvisionFormState = {
  organizationMode: "existing" | "new";
  organizationId: string;
  organizationName: string;
  billingEmail: string;
  managerName: string;
  managerEmail: string;
  managerEmployeeId: string;
  managerPassword: string;
  managerPhone: string;
  officeName: string;
  officeAddress: string;
  officeTimezone: string;
  officeCapacity: number;
};

const EMPTY_FORM: ProvisionFormState = {
  organizationMode: "new",
  organizationId: "",
  organizationName: "",
  billingEmail: "",
  managerName: "",
  managerEmail: "",
  managerEmployeeId: "",
  managerPassword: "",
  managerPhone: "",
  officeName: "",
  officeAddress: "",
  officeTimezone: "Asia/Dhaka",
  officeCapacity: 0,
};

const SELECT_CLASS =
  "h-9 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-card)] px-3 text-sm text-[var(--color-foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]";

function Field({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs text-[var(--color-muted-foreground)]">
        {label}
      </Label>
      {children}
    </div>
  );
}

export default function OrgProvisionCard({
  organizations,
  onProvisioned,
}: {
  organizations: OrgRow[];
  onProvisioned: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<ProvisionFormState>(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const activeOrganizations = organizations.filter((org) => org.platformStatus === "active");
  const update = <K extends keyof ProvisionFormState>(key: K, value: ProvisionFormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/superadmin/provision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Failed to provision workspace.");
      setSuccess(`Workspace provisioned. Invite code: ${data?.location?.inviteCode ?? "n/a"}`);
      setForm(EMPTY_FORM);
      onProvisioned();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to provision workspace.");
    } finally {
      setBusy(false);
    }
  };

  const handleOpenChange = (next: boolean) => {
    if (busy) return;
    setOpen(next);
    if (!next) {
      setError("");
      setSuccess("");
    }
  };

  return (
    <>
      <div className="relative overflow-hidden rounded-xl border border-[var(--color-primary-border)] bg-gradient-to-br from-[var(--color-office-navy)] to-[var(--color-office-purple)] p-5 text-white shadow-[0_10px_30px_rgb(10_31_61_/_0.18)]">
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-white/15 ring-1 ring-white/20 backdrop-blur">
              <ServerCog className="h-5 w-5" aria-hidden />
            </span>
            <div className="min-w-0">
              <h2 className="text-base font-semibold tracking-tight">Provision workspace</h2>
              <p className="text-sm text-white/75">
                Spin up a tenant, manager owner, and first office from a controlled internal flow.
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="secondary"
            className="shrink-0 bg-white text-[var(--color-office-navy)] hover:bg-white/90"
            onClick={() => {
              setError("");
              setSuccess("");
              setOpen(true);
            }}
          >
            <Rocket className="h-4 w-4" />
            New workspace
          </Button>
        </div>
        <div
          className="pointer-events-none absolute -right-8 -top-10 h-32 w-32 rounded-full bg-white/10 blur-2xl"
          aria-hidden
        />
      </div>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <form onSubmit={submit} className="space-y-5">
            <DialogHeader>
              <DialogTitle>Provision workspace</DialogTitle>
              <DialogDescription>
                Create a tenant, manager owner, and first office. Credentials are handed to the
                manager for first login.
              </DialogDescription>
            </DialogHeader>

            {error ? (
              <p className="rounded-md border border-[var(--color-danger-border)] bg-[var(--color-danger-muted)] px-3 py-2 text-sm text-[var(--color-danger-text)]">
                {error}
              </p>
            ) : null}
            {success ? (
              <p className="rounded-md border border-[var(--color-primary-border)] bg-[var(--color-primary-muted)] px-3 py-2 text-sm text-[var(--color-primary-text)]">
                {success}
              </p>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="provision-org-mode" label="Organization mode">
                <select
                  id="provision-org-mode"
                  className={SELECT_CLASS}
                  value={form.organizationMode}
                  onChange={(event) =>
                    update("organizationMode", event.target.value as "existing" | "new")
                  }
                >
                  <option value="new">Create new</option>
                  <option value="existing">Use existing</option>
                </select>
              </Field>

              {form.organizationMode === "existing" ? (
                <Field id="provision-org-id" label="Organization">
                  <select
                    id="provision-org-id"
                    className={SELECT_CLASS}
                    value={form.organizationId}
                    onChange={(event) => update("organizationId", event.target.value)}
                    required
                  >
                    <option value="">Select organization</option>
                    {activeOrganizations.map((org) => (
                      <option key={org.id} value={org.id}>
                        {org.name}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : (
                <>
                  <Field id="provision-org-name" label="Organization name">
                    <Input
                      id="provision-org-name"
                      value={form.organizationName}
                      onChange={(event) => update("organizationName", event.target.value)}
                      required
                    />
                  </Field>
                  <Field id="provision-billing-email" label="Billing email">
                    <Input
                      id="provision-billing-email"
                      type="email"
                      value={form.billingEmail}
                      onChange={(event) => update("billingEmail", event.target.value)}
                      required
                    />
                  </Field>
                </>
              )}
            </div>

            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">
                Manager owner
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="provision-manager-name" label="Manager name">
                  <Input
                    id="provision-manager-name"
                    value={form.managerName}
                    onChange={(event) => update("managerName", event.target.value)}
                    required
                  />
                </Field>
                <Field id="provision-manager-email" label="Manager email">
                  <Input
                    id="provision-manager-email"
                    type="email"
                    value={form.managerEmail}
                    onChange={(event) => update("managerEmail", event.target.value)}
                    required
                  />
                </Field>
                <Field id="provision-manager-employee-id" label="Employee ID">
                  <Input
                    id="provision-manager-employee-id"
                    value={form.managerEmployeeId}
                    onChange={(event) => update("managerEmployeeId", event.target.value)}
                    required
                  />
                </Field>
                <Field id="provision-manager-phone" label="Phone">
                  <Input
                    id="provision-manager-phone"
                    type="tel"
                    value={form.managerPhone}
                    onChange={(event) => update("managerPhone", event.target.value)}
                    required
                  />
                </Field>
                <Field id="provision-manager-password" label="Temporary password">
                  <Input
                    id="provision-manager-password"
                    type="password"
                    value={form.managerPassword}
                    onChange={(event) => update("managerPassword", event.target.value)}
                    required
                  />
                </Field>
              </div>
            </div>

            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">
                First office
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field id="provision-office-name" label="Office name">
                  <Input
                    id="provision-office-name"
                    value={form.officeName}
                    onChange={(event) => update("officeName", event.target.value)}
                    required
                  />
                </Field>
                <Field id="provision-office-address" label="Office address">
                  <Input
                    id="provision-office-address"
                    value={form.officeAddress}
                    onChange={(event) => update("officeAddress", event.target.value)}
                    required
                  />
                </Field>
                <Field id="provision-office-timezone" label="Timezone">
                  <Input
                    id="provision-office-timezone"
                    value={form.officeTimezone}
                    onChange={(event) => update("officeTimezone", event.target.value)}
                    required
                  />
                </Field>
                <Field id="provision-office-capacity" label="Capacity">
                  <Input
                    id="provision-office-capacity"
                    type="number"
                    value={form.officeCapacity}
                    onChange={(event) => update("officeCapacity", Number(event.target.value) || 0)}
                  />
                </Field>
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleOpenChange(false)}
                disabled={busy}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={busy}>
                <ServerCog className="h-4 w-4" />
                {busy ? "Provisioning..." : "Provision workspace"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
