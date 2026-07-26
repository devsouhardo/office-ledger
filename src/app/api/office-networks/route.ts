import { type NextRequest, NextResponse } from "next/server";
import {
  createOfficeNetwork,
  getOfficeNetworkStatus,
  listOfficeNetworks,
  officeNetworkHeaders,
} from "@/server/services/office-network";
import { requireOwnerContext, safeMessage } from "@/server/services/supabase-domain";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const auth = await requireOwnerContext();
  if (!auth.ok) return auth.response;

  try {
    const [networks, status] = await Promise.all([
      listOfficeNetworks(auth.context),
      getOfficeNetworkStatus(auth.context, req, true),
    ]);

    return NextResponse.json({ networks, status }, { headers: officeNetworkHeaders() });
  } catch (error) {
    return NextResponse.json(
      { error: safeMessage(error, "Failed to load office networks.") },
      { status: 500, headers: officeNetworkHeaders() },
    );
  }
}

export async function POST(req: NextRequest) {
  const auth = await requireOwnerContext();
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json();
    return await createOfficeNetwork(auth.context, req, body);
  } catch (error) {
    return NextResponse.json(
      { error: safeMessage(error, "Failed to save office network.") },
      { status: 500, headers: officeNetworkHeaders() },
    );
  }
}
