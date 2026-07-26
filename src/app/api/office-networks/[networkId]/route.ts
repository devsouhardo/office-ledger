import { type NextRequest, NextResponse } from "next/server";
import {
  deleteOfficeNetwork,
  officeNetworkHeaders,
  updateOfficeNetwork,
} from "@/server/services/office-network";
import { requireOwnerContext, safeMessage } from "@/server/services/supabase-domain";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

type Params = { params: Promise<{ networkId: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  const auth = await requireOwnerContext();
  if (!auth.ok) return auth.response;

  try {
    const { networkId } = await params;
    const body = await req.json();
    return await updateOfficeNetwork(auth.context, req, networkId, body);
  } catch (error) {
    return NextResponse.json(
      { error: safeMessage(error, "Failed to update office network.") },
      { status: 500, headers: officeNetworkHeaders() },
    );
  }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const auth = await requireOwnerContext();
  if (!auth.ok) return auth.response;

  try {
    const { networkId } = await params;
    return await deleteOfficeNetwork(auth.context, networkId);
  } catch (error) {
    return NextResponse.json(
      { error: safeMessage(error, "Failed to delete office network.") },
      { status: 500, headers: officeNetworkHeaders() },
    );
  }
}
