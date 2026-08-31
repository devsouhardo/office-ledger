/** Pure query/validation rules extracted from superadmin.ts so they are unit-testable without next. */

export type MembershipStatusKey = "active" | "pending" | "deactivated" | "rejected";
export type MembershipStatusSummary = {
  totalMembers: number;
  byStatus: Record<MembershipStatusKey, number>;
};
export type PaginationRange = {
  page: number;
  pageSize: number;
  from: number;
  to: number;
};
export type MemberUpdateFailure = { status: number; message: string };

export const MEMBERSHIP_STATUS_KEYS: readonly MembershipStatusKey[] = [
  "active",
  "pending",
  "deactivated",
  "rejected",
];

export function positivePageNumber(value: string | null | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function resolvePaginationRange(input: {
  page: string | null;
  pageSize: string | null;
  defaultPageSize: number;
  maxPageSize: number;
}): PaginationRange {
  const page = positivePageNumber(input.page, 1);
  const pageSize = Math.min(
    positivePageNumber(input.pageSize, input.defaultPageSize),
    input.maxPageSize,
  );
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  return { page, pageSize, from, to };
}

export function totalPageCount(totalItems: number, pageSize: number): number {
  if (!Number.isInteger(pageSize) || pageSize < 1) return 1;
  if (!Number.isFinite(totalItems) || totalItems <= 0) return 1;
  return Math.max(1, Math.ceil(totalItems / pageSize));
}

export function summarizeMembershipStatuses(
  rows: readonly { status?: string | null }[],
): MembershipStatusSummary {
  const byStatus: Record<MembershipStatusKey, number> = {
    active: 0,
    pending: 0,
    deactivated: 0,
    rejected: 0,
  };

  MEMBERSHIP_STATUS_KEYS.forEach((key) => {
    const count = rows.filter((row) => row.status === key).length;
    byStatus[key] = count;
  });

  return {
    totalMembers: rows.length,
    byStatus,
  };
}

export function distinctUserIds(rows: readonly { user_id?: string | null }[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  rows.forEach((row) => {
    const id = row.user_id;
    if (id && typeof id === "string" && id.trim() && !seen.has(id)) {
      seen.add(id);
      result.push(id);
    }
  });

  return result;
}

export function countRowsByOrganization(
  rows: readonly { organization_id?: string | null }[],
  organizationIds: readonly string[],
): Map<string, number> {
  const counts = new Map<string, number>();

  // Initialize all organization IDs with 0
  organizationIds.forEach((id) => {
    if (!counts.has(id)) {
      counts.set(id, 0);
    }
  });

  // Count rows by organization_id, but only for orgs in organizationIds
  rows.forEach((row) => {
    const orgId = row.organization_id;
    if (orgId && typeof orgId === "string" && counts.has(orgId)) {
      counts.set(orgId, (counts.get(orgId) ?? 0) + 1);
    }
  });

  return counts;
}

export function resolveMemberUpdateFailure(input: {
  membershipErrorMessage: string;
  isUniqueViolation: boolean;
  rollbackErrorMessage: string | null;
}): MemberUpdateFailure {
  // Returning 409 "employee ID taken" would tell the client nothing changed, while the profile
  // is in fact mutated (if there was a prior user update). A partially-applied write is a 500.
  if (input.rollbackErrorMessage === null) {
    if (input.isUniqueViolation) {
      return { status: 409, message: "That employee ID is already assigned in this organization." };
    }
    return { status: 500, message: input.membershipErrorMessage };
  }
  return {
    status: 500,
    message: `${input.membershipErrorMessage} The member's name/phone changes could not be rolled back and may still be applied: ${input.rollbackErrorMessage}`,
  };
}

export function isIsoCalendarDate(value: string): boolean {
  // Round-trip algorithm: parse the date and re-serialize to ensure the value is a valid calendar date.
  // parseIsoDateKey in supabase-domain.ts does the same thing but that file imports next/server,
  // so importing it would make this module untestable.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  if (parsed.getUTCFullYear() < 1) return false;
  return parsed.toISOString().slice(0, 10) === value;
}
