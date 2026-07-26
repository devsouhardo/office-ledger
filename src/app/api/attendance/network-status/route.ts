import { type NextRequest, NextResponse } from "next/server";
import { getOfficeNetworkStatus, officeNetworkHeaders } from "@/server/services/office-network";
import { requireActiveContext, safeMessage } from "@/server/services/supabase-domain";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const auth = await requireActiveContext();
  if (!auth.ok) return auth.response;

  try {
    const includeOwnerDiagnostics = Boolean(auth.context.isOwner || auth.context.isSuperadmin);
    const status = await getOfficeNetworkStatus(auth.context, req, includeOwnerDiagnostics);
    return NextResponse.json(status, { headers: officeNetworkHeaders() });
  } catch (error) {
    return NextResponse.json(
      { error: safeMessage(error, "Failed to read office network status.") },
      { status: 500, headers: officeNetworkHeaders() },
    );
  }
}
