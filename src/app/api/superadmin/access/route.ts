import type { NextRequest } from "next/server";
import { handleSuperadminAccess } from "@/server/services/superadmin";

export async function GET(req: NextRequest) {
  return handleSuperadminAccess(req);
}

export async function POST(req: NextRequest) {
  return handleSuperadminAccess(req);
}

export async function DELETE(req: NextRequest) {
  return handleSuperadminAccess(req);
}
