import type { NextRequest } from "next/server";
import { handleSuperadminOrganizationAction } from "@/server/services/superadmin";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ organizationId: string }> },
) {
  const { organizationId } = await context.params;
  return handleSuperadminOrganizationAction(req, organizationId);
}
