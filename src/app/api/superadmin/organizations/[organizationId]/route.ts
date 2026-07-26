import type { NextRequest } from "next/server";
import {
  handleSuperadminOrganizationDetail,
  handleSuperadminPurgeExecute,
} from "@/server/services/superadmin";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ organizationId: string }> },
) {
  const { organizationId } = await context.params;
  return handleSuperadminOrganizationDetail(req, organizationId);
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ organizationId: string }> },
) {
  const { organizationId } = await context.params;
  return handleSuperadminPurgeExecute(req, organizationId);
}
