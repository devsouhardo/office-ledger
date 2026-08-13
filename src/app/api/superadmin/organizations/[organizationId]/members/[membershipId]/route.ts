// src/app/api/superadmin/organizations/[organizationId]/members/[membershipId]/route.ts
import type { NextRequest } from "next/server";
import {
  handleSuperadminOrganizationMemberDetail,
  handleSuperadminOrganizationMemberUpdate,
} from "@/server/services/superadmin";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ organizationId: string; membershipId: string }> },
) {
  const { organizationId, membershipId } = await context.params;
  return handleSuperadminOrganizationMemberDetail(req, organizationId, membershipId);
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ organizationId: string; membershipId: string }> },
) {
  const { organizationId, membershipId } = await context.params;
  return handleSuperadminOrganizationMemberUpdate(req, organizationId, membershipId);
}
