import { NextResponse } from "next/server";
import { requireOrganizationOwner } from "@/lib/membership-context";
import { AuditLog } from "@/models/AuditLog";
import { safeErrorMessage } from "@/lib/format";

export async function GET() {
  try {
    const auth = await requireOrganizationOwner();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const logs = await AuditLog.find({ organizationId: auth.context.organizationId, locationId: auth.context.locationId }).sort({ createdAt: -1 }).limit(200).lean();
    return NextResponse.json({ logs: logs.map((log) => ({ id: log._id.toString(), action: log.action, targetType: log.targetType, targetId: log.targetId?.toString?.() ?? null, note: log.note ?? "", createdAt: log.createdAt.toISOString() })) });
  } catch (error) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to load audit trail.") }, { status: 500 });
  }
}
