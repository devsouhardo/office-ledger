import type { NextRequest } from "next/server";
import { handleBillingSuccess } from "@/server/services/billing";

export async function GET(req: NextRequest) {
  return handleBillingSuccess(req);
}

export async function POST(req: NextRequest) {
  return handleBillingSuccess(req);
}
