import { NextResponse } from "next/server";
import { requireManager } from "@/lib/membership-context";
import { HolidayChangeRequest } from "@/models/HolidayChangeRequest";
import { safeErrorMessage } from "@/lib/format";

export async function GET() {
  try {
    const auth = await requireManager();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const requests = await HolidayChangeRequest.find({ locationId: auth.context.locationId }).sort({ status: 1, date: 1 }).limit(200).lean();
    return NextResponse.json({ requests: requests.map((request) => ({
      id: request._id.toString(),
      action: request.action,
      status: request.status,
      date: request.date,
      title: request.title,
      note: request.note ?? "",
      holidayId: request.holidayId?.toString?.() ?? null,
      createdAt: request.createdAt?.toISOString?.() ?? null,
    })) });
  } catch (error) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to load holiday requests.") }, { status: 500 });
  }
}
