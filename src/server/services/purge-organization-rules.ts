// src/server/services/purge-organization-rules.ts
/** Pure rules mirroring purge_organization SQL — unit-tested for multi-tenant safety. */

export type MembershipStatus = "pending" | "active" | "rejected" | "deactivated";

export type MembershipRef = {
  id: string;
  organizationId: string;
  status: MembershipStatus;
  createdAt: string;
};

/** Phase 3: statuses eligible as a new active_membership_id after purge. */
export const FALLBACK_ACTIVE_MEMBERSHIP_STATUSES: readonly MembershipStatus[] = [
  "pending",
  "active",
];

/**
 * Phase 4: statuses that mean the user still belongs to another org and must
 * not be queued for auth.users deletion. Includes deactivated/rejected so a
 * soft-removed membership still protects the account (Bug 4).
 */
export const AUTH_CLEANUP_PROTECTING_STATUSES: readonly MembershipStatus[] = [
  "pending",
  "active",
  "rejected",
  "deactivated",
];

/**
 * Mirrors Phase 3 of purge_organization: when the active membership is in the
 * purged org, fall back to the newest active/pending membership in another org.
 */
export function resolveActiveMembershipAfterOrgPurge(
  memberships: MembershipRef[],
  purgedOrgId: string,
  currentActiveMembershipId: string | null,
): string | null {
  const active = memberships.find((m) => m.id === currentActiveMembershipId);
  if (!active || active.organizationId !== purgedOrgId) {
    return currentActiveMembershipId;
  }

  const fallback = memberships
    .filter(
      (m) =>
        m.organizationId !== purgedOrgId && FALLBACK_ACTIVE_MEMBERSHIP_STATUSES.includes(m.status),
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

  return fallback?.id ?? null;
}

/**
 * Mirrors Phase 4 outbox filter: queue auth delete only when the user has no
 * protecting membership outside the purged org.
 */
export function shouldQueueAuthUserCleanup(
  memberships: MembershipRef[],
  purgedOrgId: string,
): boolean {
  const belongsToPurgedOrg = memberships.some((m) => m.organizationId === purgedOrgId);
  if (!belongsToPurgedOrg) return false;

  return !memberships.some(
    (m) => m.organizationId !== purgedOrgId && AUTH_CLEANUP_PROTECTING_STATUSES.includes(m.status),
  );
}

/** Skip auth delete when the user still owns surviving organizations as creator. */
export function shouldSkipAuthDeleteDueToCreatedOrgs(
  survivingOrgIdsCreatedByUser: string[],
): boolean {
  return survivingOrgIdsCreatedByUser.length > 0;
}

/** API guard before purge confirm/execute (TC-12 / TC-13). */
export function purgePlatformStatusError(platformStatus: string | null | undefined): string | null {
  if (platformStatus === "purging") return "Organization is already being purged.";
  if (platformStatus === "deleted") return "Organization is already deleted.";
  return null;
}
