"use client";

import { useEffect, useState } from "react";
import { PageContainer, PageHeader, SectionCard, StatusBadge } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { useAppSession as useSession } from "@/lib/use-app-session";

type MembershipInfo = {
  employeeId?: string;
  department?: string;
  designation?: string;
  address?: string;
  bloodGroup?: string;
  joiningDate?: string | null;
  role?: string;
  status?: string;
} | null;

const bloodGroupOptions = ["", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"];

function ProfileField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">
        {label}
      </p>
      {children}
    </div>
  );
}

export default function MyProfilePage() {
  const { data: session, update } = useSession();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ name: "", phone: "", address: "", bloodGroup: "" });
  const [membership, setMembership] = useState<MembershipInfo>(null);

  useEffect(() => {
    setForm((current) => ({ ...current, name: session?.user?.name ?? "" }));
  }, [session?.user?.name]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const response = await fetch("/api/memberships/current", { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json();
      if (!cancelled) {
        setMembership(data.membership ?? null);
        setForm((current) => ({
          ...current,
          phone: data.user?.phone ?? current.phone,
          address: data.membership?.address ?? "",
          bloodGroup: data.membership?.bloodGroup ?? "",
        }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const saveProfile = async () => {
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/me/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.error || "Failed to update profile.");
        return;
      }
      await update?.({ name: data.user?.full_name ?? data.user?.name ?? form.name });
      if (data.membership) setMembership(data.membership);
      setEditing(false);
    } catch {
      setError("Failed to update profile.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Personal profile"
        title="My Profile"
        description="Your personal account is separate from company employment records."
      />

      <SectionCard
        title="Account identity"
        description="You can edit your own name and phone. Email stays read-only."
        action={
          !editing ? (
            <Button size="sm" onClick={() => setEditing(true)}>
              Edit profile
            </Button>
          ) : null
        }
      >
        <div className="grid gap-5 md:grid-cols-2">
          <ProfileField label="Name">
            {editing ? (
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            ) : (
              <p className="text-sm font-medium text-[var(--color-foreground)]">
                {session?.user?.name ?? "Not available"}
              </p>
            )}
          </ProfileField>
          <ProfileField label="Email">
            <p className="text-sm font-medium text-[var(--color-foreground)]">
              {session?.user?.email ?? "Not available"}
            </p>
          </ProfileField>
          <ProfileField label="Phone">
            {editing ? (
              <Input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="Contact number"
              />
            ) : (
              <p className="text-sm font-medium text-[var(--color-foreground)]">
                {form.phone || "Not added"}
              </p>
            )}
          </ProfileField>
          <ProfileField label="Address">
            {editing ? (
              <Textarea
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                placeholder="Your current address"
              />
            ) : (
              <p className="text-sm font-medium text-[var(--color-foreground)]">
                {form.address || "Not added"}
              </p>
            )}
          </ProfileField>
          <ProfileField label="Blood group">
            {editing ? (
              <select
                value={form.bloodGroup}
                onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })}
                className="h-10 w-full rounded-md border border-[var(--color-border)] bg-[var(--color-card)] px-3 text-sm text-[var(--color-foreground)] shadow-sm outline-none focus:border-[var(--color-primary)] focus:ring-2 focus:ring-[var(--color-primary)]/20"
              >
                {bloodGroupOptions.map((group) => (
                  <option key={group || "empty"} value={group}>
                    {group || "Select blood group"}
                  </option>
                ))}
              </select>
            ) : (
              <p className="text-sm font-medium text-[var(--color-foreground)]">
                {form.bloodGroup || "Not added"}
              </p>
            )}
          </ProfileField>
          <ProfileField label="Access">
            <StatusBadge
              label={
                session?.user?.activeMembershipId ? "Active membership" : "Onboarding required"
              }
              tone={session?.user?.activeMembershipId ? "success" : "warning"}
            />
          </ProfileField>
        </div>

        {editing && (
          <>
            <Separator className="my-5" />
            {error && <p className="mb-4 text-sm text-[var(--color-danger-text)]">{error}</p>}
            <div className="flex flex-wrap gap-2">
              <Button disabled={saving} onClick={saveProfile}>
                {saving ? "Saving..." : "Save changes"}
              </Button>
              <Button
                variant="outline"
                disabled={saving}
                onClick={() => {
                  setEditing(false);
                  setError("");
                }}
              >
                Cancel
              </Button>
            </div>
          </>
        )}
      </SectionCard>

      <SectionCard
        title="Company information"
        description="Core employment fields are managed by your company administrator. You can update your own address and blood group from your profile."
      >
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <ProfileField label="Employee ID">
            <p className="text-sm font-medium text-[var(--color-foreground)]">
              {membership?.employeeId || "Not assigned"}
            </p>
          </ProfileField>
          <ProfileField label="Department">
            <p className="text-sm font-medium text-[var(--color-foreground)]">
              {membership?.department || "Not assigned"}
            </p>
          </ProfileField>
          <ProfileField label="Designation">
            <p className="text-sm font-medium text-[var(--color-foreground)]">
              {membership?.designation || "Not assigned"}
            </p>
          </ProfileField>
          <ProfileField label="Address">
            <p className="text-sm font-medium text-[var(--color-foreground)]">
              {membership?.address || "Not added"}
            </p>
          </ProfileField>
          <ProfileField label="Blood group">
            <p className="text-sm font-medium text-[var(--color-foreground)]">
              {membership?.bloodGroup || "Not added"}
            </p>
          </ProfileField>
          <ProfileField label="Role">
            <p className="text-sm font-medium text-[var(--color-foreground)] capitalize">
              {membership?.role || "No active role"}
            </p>
          </ProfileField>
          <ProfileField label="Membership status">
            <StatusBadge
              label={membership?.status || "No membership"}
              tone={membership?.status === "active" ? "success" : "warning"}
            />
          </ProfileField>
        </div>
      </SectionCard>
    </PageContainer>
  );
}
