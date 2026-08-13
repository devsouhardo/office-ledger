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

export type PaymentTransactionRow = {
  id: string;
  tran_id: string;
  amount: number;
  currency: string;
  status: string;
  failure_reason?: string | null;
  created_at: string;
  updated_at: string;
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

export type OrgMemberRow = {
  id: string;
  userId: string;
  name: string;
  email: string;
  phone: string;
  employeeId: string;
  role: "employee" | "manager" | string;
  status: "pending" | "active" | "rejected" | "deactivated" | string;
  isOwner: boolean;
  department: string;
  designation: string;
  joiningDate: string | null;
  address: string;
  bloodGroup: string;
  locationId: string | null;
  locationName: string;
  createdAt: string;
  approvedAt: string | null;
  deactivatedAt: string | null;
};

export type OrgMemberDetailResponse = {
  organization: { id: string; name: string };
  member: OrgMemberRow;
};

export type OrgMemberUpdateResponse = {
  member: OrgMemberRow;
};

export type OrgMembersPagination = {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
};

export type OrgMembersResponse = {
  organization: { id: string; name: string };
  members: OrgMemberRow[];
  pagination: OrgMembersPagination;
  summary: {
    totalMembers: number;
    byStatus: {
      active: number;
      pending: number;
      deactivated: number;
      rejected: number;
    };
  };
};

export function statusVariant(
  status?: string,
): "default" | "secondary" | "warning" | "danger" | "outline" {
  if (status === "active") return "default";
  if (
    status === "pending" ||
    status === "purging" ||
    status === "grace" ||
    status === "risk_hold"
  )
    return "warning";
  if (
    status === "expired" ||
    status === "suspended" ||
    status === "cancelled" ||
    status === "deleted" ||
    status === "rejected" ||
    status === "deactivated"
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

export async function patchJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    cache: "no-store",
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || "Request failed.");
  return data as T;
}
