import type { NextRequest } from "next/server";
import { handleBillingFailure } from "@/server/services/billing";

export async function GET(req: NextRequest) {
  return handleBillingFailure(req, "cancelled");
}

export async function POST(req: NextRequest) {
  return handleBillingFailure(req, "cancelled");
}
