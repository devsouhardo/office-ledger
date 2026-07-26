import type { NextRequest } from "next/server";
import { handleSuperadminSupportNotes } from "@/server/services/superadmin";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ organizationId: string }> },
) {
  const { organizationId } = await context.params;
  return handleSuperadminSupportNotes(req, organizationId);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ organizationId: string }> },
) {
  const { organizationId } = await context.params;
  return handleSuperadminSupportNotes(req, organizationId);
}
