// src/app/api/superadmin/organizations/[organizationId]/members/route.ts
import type { NextRequest } from "next/server";
import { handleSuperadminOrganizationMembers } from "@/server/services/superadmin";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ organizationId: string }> },
) {
  const { organizationId } = await context.params;
  return handleSuperadminOrganizationMembers(req, organizationId);
}
