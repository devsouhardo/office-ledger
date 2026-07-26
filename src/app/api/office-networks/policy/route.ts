import { type NextRequest, NextResponse } from "next/server";
import { officeNetworkHeaders, updateOfficeNetworkPolicy } from "@/server/services/office-network";
import { requireOwnerContext, safeMessage } from "@/server/services/supabase-domain";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

export async function PATCH(req: NextRequest) {
  const auth = await requireOwnerContext();
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json().catch(() => ({}));
    return await updateOfficeNetworkPolicy(auth.context, body);
  } catch (error) {
    return NextResponse.json(
      { error: safeMessage(error, "Failed to update office network policy.") },
      { status: 500, headers: officeNetworkHeaders() },
    );
  }
}
