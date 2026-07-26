import type { NextRequest } from "next/server";
import { handleSubscriptionEmailCron } from "@/server/services/subscription-email-cron";

export async function GET(req: NextRequest) {
  return handleSubscriptionEmailCron(req);
}

export async function POST(req: NextRequest) {
  return handleSubscriptionEmailCron(req);
}
