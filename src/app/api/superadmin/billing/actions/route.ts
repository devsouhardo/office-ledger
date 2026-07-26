import type { NextRequest } from "next/server";
import { handleSuperadminBillingAction } from "@/server/services/superadmin";

export async function POST(req: NextRequest) {
  return handleSuperadminBillingAction(req);
}
