import type { NextRequest } from "next/server";
import { handleBillingIpn } from "@/server/services/billing";

export async function POST(req: NextRequest) {
  return handleBillingIpn(req);
}
