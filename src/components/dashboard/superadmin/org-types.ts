// src/components/dashboard/superadmin/org-types.ts
export type OrgSubscription = {
  id?: string;
  status: string;
  effectiveStatus: string;
  isActive?: boolean;
  inGrace?: boolean;
  currentPeriodStart?: string | null;
  currentPeriodEnd?: string | null;
  graceEndsAt?: string | null;
  plan?: null | { id?: string; name: string; code?: string; amount: number; currency: string };
};

export type OrgRow = {
  id: string;
  name: string;
  billingEmail: string;
  platformStatus: "active" | "suspended" | "deleted" | "purging";
  suspendedAt?: string | null;
  suspensionReason?: string | null;
  internalTags: string[];
  internalNote?: string | null;
  isActive?: boolean;
  createdAt: string;
  owner: null | { id?: string; name: string; email: string; phone?: string };
  memberCount: number;
  locationCount: number;
  subscription: OrgSubscription;
};

export type SupportNoteRow = {
  id: string;
  organization_id: string;
  note: string;
  tags?: string[] | null;
  created_by_user_id?: string | null;
  created_at: string;
};

export type AuditLogRow = {
  id: string;
  organization_id?: string | null;
  action: string;
  target_type?: string | null;
  reason?: string | null;
  actor_user_id?: string | null;
  created_at: string;
};

export function statusVariant(
  status?: string,
): "default" | "secondary" | "warning" | "danger" | "outline" {
  if (status === "active") return "default";
  if (status === "purging" || status === "grace") return "warning";
  if (
    status === "expired" ||
    status === "suspended" ||
    status === "cancelled" ||
    status === "deleted"
  )
    return "danger";
  return "outline";
}

export function formatDate(value?: string | null) {
  if (!value) return "Not set";
  return new Date(value).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatMoney(amount?: number, currency = "BDT") {
  return `${currency} ${Number(amount ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export async function getJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, { cache: "no-store", signal });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || "Request failed.");
  return data as T;
}
