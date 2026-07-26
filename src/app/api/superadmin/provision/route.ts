// src/app/api/superadmin/provision/route.ts
import type { NextRequest } from "next/server";
import { handleSuperadminProvision } from "@/server/services/superadmin";

export async function POST(req: NextRequest) {
  return handleSuperadminProvision(req);
}
