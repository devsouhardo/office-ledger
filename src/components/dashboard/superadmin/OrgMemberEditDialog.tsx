// src/components/dashboard/superadmin/OrgMemberEditDialog.tsx
"use client";

import { useEffect, useState } from "react";
import { InlineAlert } from "@/components/app/ui";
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
import {
  getJson,
  patchJson,
  type OrgMemberDetailResponse,
  type OrgMemberRow,
  type OrgMemberUpdateResponse,
} from "./org-types";

const BLOOD_GROUP_OPTIONS = ["", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

type EditDraft = {
  name: string;
  phone: string;
  employeeId: string;
  department: string;
  designation: string;
  joiningDate: string;
  address: string;
  bloodGroup: string;
};

const EMPTY_DRAFT: EditDraft = {
  name: "",
  phone: "",
  employeeId: "",
  department: "",
  designation: "",
  joiningDate: "",
  address: "",
  bloodGroup: "",
};

function draftFromMember(member: OrgMemberRow): EditDraft {
  return {
    name: member.name || "",
    phone: member.phone || "",
    employeeId: member.employeeId || "",
    department: member.department || "",
    designation: member.designation || "",
    joiningDate: member.joiningDate ? member.joiningDate.slice(0, 10) : "",
    address: member.address || "",
    bloodGroup: member.bloodGroup || "",
  };
}

export default function OrgMemberEditDialog({
  open,
  organizationId,
  membershipId,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  organizationId: string;
  membershipId: string | null;
  onOpenChange: (open: boolean) => void;
  onSaved: (member: OrgMemberRow) => void;
}) {
  const [member, setMember] = useState<OrgMemberRow | null>(null);
  const [draft, setDraft] = useState<EditDraft>(EMPTY_DRAFT);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [successText, setSuccessText] = useState("");

  useEffect(() => {
    if (!open || !membershipId) return;
    const controller = new AbortController();
    setLoading(true);
    setErrorText("");
    setSuccessText("");
    setMember(null);
    setDraft(EMPTY_DRAFT);

    void (async () => {
      try {
        const data = await getJson<OrgMemberDetailResponse>(
          `/api/superadmin/organizations/${organizationId}/members/${membershipId}`,
          { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        setMember(data.member);
        setDraft(draftFromMember(data.member));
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

  const updateField = <K extends keyof EditDraft>(key: K, value: EditDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };

  const handleSave = async () => {
    if (!membershipId || !member) return;
    setSaving(true);
    setErrorText("");
    setSuccessText("");
    try {
      const data = await patchJson<OrgMemberUpdateResponse>(
        `/api/superadmin/organizations/${organizationId}/members/${membershipId}`,
        {
          name: draft.name,
          phone: draft.phone,
          employeeId: draft.employeeId,
          department: draft.department,
          designation: draft.designation,
          joiningDate: draft.joiningDate,
          address: draft.address,
          bloodGroup: draft.bloodGroup,
        },
      );
      setMember(data.member);
      setDraft(draftFromMember(data.member));
      setSuccessText("Profile updated.");
      onSaved(data.member);
    } catch (error) {
      setErrorText(error instanceof Error ? error.message : "Failed to update member.");
    } finally {
      setSaving(false);
    }
  };

  const busy = loading || saving;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit profile</DialogTitle>
          <DialogDescription>
            Update identity and employment fields. Email, role, status, and owner stay read-only.
          </DialogDescription>
        </DialogHeader>

        {errorText ? <InlineAlert tone="danger">{errorText}</InlineAlert> : null}
        {successText ? <InlineAlert tone="success">{successText}</InlineAlert> : null}

        {loading ? (
          <p className="text-sm text-[var(--color-muted-foreground)]">Loading profile…</p>
        ) : member ? (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="member-edit-name">Full name</Label>
                <Input
                  id="member-edit-name"
                  value={draft.name}
                  disabled={busy}
                  onChange={(event) => updateField("name", event.target.value)}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="member-edit-email">Email</Label>
                <Input id="member-edit-email" value={member.email} disabled readOnly />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="member-edit-phone">Phone</Label>
                <Input
                  id="member-edit-phone"
                  value={draft.phone}
                  disabled={busy}
                  onChange={(event) => updateField("phone", event.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="member-edit-employee-id">Employee ID</Label>
                <Input
                  id="member-edit-employee-id"
                  value={draft.employeeId}
                  disabled={busy}
                  onChange={(event) => updateField("employeeId", event.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="member-edit-role">Role</Label>
                <Input
                  id="member-edit-role"
                  value={member.isOwner ? "Owner" : member.role}
                  disabled
                  readOnly
                  className="capitalize"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="member-edit-status">Status</Label>
                <Input
                  id="member-edit-status"
                  value={member.status}
                  disabled
                  readOnly
                  className="capitalize"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="member-edit-department">Department</Label>
                <Input
                  id="member-edit-department"
                  value={draft.department}
                  disabled={busy}
                  onChange={(event) => updateField("department", event.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="member-edit-designation">Designation</Label>
                <Input
                  id="member-edit-designation"
                  value={draft.designation}
                  disabled={busy}
                  onChange={(event) => updateField("designation", event.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="member-edit-joining">Joining date</Label>
                <Input
                  id="member-edit-joining"
                  type="date"
                  value={draft.joiningDate}
                  disabled={busy}
                  onChange={(event) => updateField("joiningDate", event.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="member-edit-blood">Blood group</Label>
                <select
                  id="member-edit-blood"
                  className="flex h-10 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-background)] px-3 py-2 text-sm text-[var(--color-foreground)] disabled:cursor-not-allowed disabled:opacity-50"
                  value={draft.bloodGroup}
                  disabled={busy}
                  onChange={(event) => updateField("bloodGroup", event.target.value)}
                >
                  {BLOOD_GROUP_OPTIONS.map((group) => (
                    <option key={group || "none"} value={group}>
                      {group || "Not set"}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="member-edit-address">Address</Label>
                <Input
                  id="member-edit-address"
                  value={draft.address}
                  disabled={busy}
                  onChange={(event) => updateField("address", event.target.value)}
                />
              </div>
            </div>
          </div>
        ) : null}

        <DialogFooter>
          <Button type="button" variant="outline" disabled={saving} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={busy || !member} onClick={() => void handleSave()}>
            {saving ? "Saving…" : "Save changes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
