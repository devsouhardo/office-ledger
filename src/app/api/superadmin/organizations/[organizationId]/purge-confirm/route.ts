import type { NextRequest } from "next/server";
import { handleSuperadminPurgeConfirm } from "@/server/services/superadmin";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ organizationId: string }> },
) {
  const { organizationId } = await context.params;
  return handleSuperadminPurgeConfirm(req, organizationId);
}
