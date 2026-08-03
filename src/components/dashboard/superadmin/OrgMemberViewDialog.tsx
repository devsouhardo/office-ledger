// src/components/dashboard/superadmin/OrgMemberViewDialog.tsx
"use client";

import { useEffect, useState } from "react";
import { InlineAlert } from "@/components/app/ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  formatDate,
  getJson,
  statusVariant,
  type OrgMemberDetailResponse,
  type OrgMemberRow,
} from "./org-types";

function roleLabel(member: OrgMemberRow) {
  if (member.isOwner) return "Owner";
  if (member.role === "manager") return "Manager";
  return "Employee";
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-medium uppercase tracking-wide text-[var(--color-muted-foreground)]">
        {label}
      </p>
      <p className="mt-1 break-words text-sm text-[var(--color-foreground)]">{value || "—"}</p>
    </div>
  );
}

export default function OrgMemberViewDialog({
  open,
  organizationId,
  membershipId,
  onOpenChange,
}: {
  open: boolean;
  organizationId: string;
  membershipId: string | null;
  onOpenChange: (open: boolean) => void;
}) {
  const [member, setMember] = useState<OrgMemberRow | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState("");

  useEffect(() => {
    if (!open || !membershipId) return;
    const controller = new AbortController();
    setLoading(true);
    setErrorText("");
    setMember(null);

    void (async () => {
      try {
        const data = await getJson<OrgMemberDetailResponse>(
          `/api/superadmin/organizations/${organizationId}/members/${membershipId}`,
          { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        setMember(data.member);
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof Error && error.name === "AbortError") return;
        setErrorText(error instanceof Error ? error.message : "Failed to load member.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();

    return () => controller.abort();
  }, [open, organizationId, membershipId]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>View profile</DialogTitle>
          <DialogDescription>
            Read-only member details for this organization.
          </DialogDescription>
        </DialogHeader>

        {errorText ? <InlineAlert tone="danger">{errorText}</InlineAlert> : null}

        {loading ? (
          <p className="text-sm text-[var(--color-muted-foreground)]">Loading profile…</p>
        ) : member ? (
          <div className="space-y-5">
            <section className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-muted-foreground)]">
                Identity
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Name" value={member.name} />
                <Field label="Email" value={member.email} />
                <Field label="Phone" value={member.phone} />
              </div>
            </section>

            <section className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-muted-foreground)]">
                Employment
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Employee ID" value={member.employeeId} />
                <div className="min-w-0">
                  <p className="text-xs font-medium uppercase tracking-wide text-[var(--color-muted-foreground)]">
                    Role
                  </p>
                  <p className="mt-1 text-sm text-[var(--color-foreground)]">{roleLabel(member)}</p>
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-medium uppercase tracking-wide text-[var(--color-muted-foreground)]">
                    Status
                  </p>
                  <div className="mt-1">
                    <Badge variant={statusVariant(member.status)} className="capitalize">
                      {member.status}
                    </Badge>
                  </div>
                </div>
                <Field label="Owner" value={member.isOwner ? "Yes" : "No"} />
                <Field label="Department" value={member.department} />
                <Field label="Designation" value={member.designation} />
                <Field label="Joining date" value={formatDate(member.joiningDate)} />
                <Field label="Location" value={member.locationName} />
              </div>
            </section>

            <section className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-muted-foreground)]">
                Additional
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Address" value={member.address} />
                <Field label="Blood group" value={member.bloodGroup} />
              </div>
            </section>
          </div>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
