import type { NextRequest } from "next/server";
import { handleSuperadminOrganizations } from "@/server/services/superadmin";

export async function GET(req: NextRequest) {
  return handleSuperadminOrganizations(req);
}
