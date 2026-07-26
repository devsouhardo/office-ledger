import type { NextRequest } from "next/server";
import { handleBillingCheckout } from "@/server/services/billing";

export async function POST(req: NextRequest) {
  return handleBillingCheckout(req);
}
