import { NextResponse } from "next/server";
import { requireActiveMembership, requireManager } from "@/lib/membership-context";
import { OfficeHoliday } from "@/models/OfficeHoliday";
import { HolidayChangeRequest } from "@/models/HolidayChangeRequest";
import { writeAuditLog } from "@/lib/audit-log";
import { notifyActiveWorkspaceMembers, notifyManagers } from "@/lib/notifications";
import { safeErrorMessage } from "@/lib/format";

function serializeHoliday(record: { _id: unknown; date: string; title: string; note?: string | null; isActive?: boolean; createdAt?: Date }) {
  return {
    _id: record._id?.toString(),
    id: record._id?.toString(),
    date: record.date,
    title: record.title,
    note: record.note ?? "",
    isActive: record.isActive ?? true,
    createdAt: record.createdAt?.toISOString?.() ?? null,
  };
}

function serializeRequest(record: { _id: unknown; action: string; status: string; date: string; title: string; note?: string | null; holidayId?: { toString(): string } | null; createdAt?: Date }) {
  return {
    id: record._id?.toString(),
    action: record.action,
    status: record.status,
    date: record.date,
    title: record.title,
    note: record.note ?? "",
    holidayId: record.holidayId?.toString?.() ?? null,
    createdAt: record.createdAt?.toISOString?.() ?? null,
  };
}

export async function GET(req: Request) {
  try {
    const auth = await requireActiveMembership();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const url = new URL(req.url);
    const month = url.searchParams.get("month") ?? "";
    const query: Record<string, unknown> = { locationId: auth.context.locationId, isActive: true };
    if (/^\d{4}-\d{2}$/.test(month)) query.date = { $gte: `${month}-01`, $lte: `${month}-31` };

    const [holidays, requests] = await Promise.all([
      OfficeHoliday.find(query).sort({ date: 1 }).lean(),
      auth.context.role === "manager" || auth.context.isSuperadmin
        ? HolidayChangeRequest.find({ locationId: auth.context.locationId, status: "pending", ...( /^\d{4}-\d{2}$/.test(month) ? { date: { $gte: `${month}-01`, $lte: `${month}-31` } } : {} ) }).sort({ date: 1 }).lean()
        : [],
    ]);

    return NextResponse.json({ holidays: holidays.map(serializeHoliday), pendingRequests: requests.map(serializeRequest) });
  } catch (error: unknown) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to load office holidays.") }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireManager();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const body = await req.json();
    const date = typeof body.date === "string" ? body.date.trim() : "";
    const title = typeof body.title === "string" && body.title.trim() ? body.title.trim() : "Office Holiday";
    const note = typeof body.note === "string" ? body.note.trim() : "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: "A valid holiday date is required." }, { status: 400 });

    if (auth.context.isSupermanager || auth.context.isSuperadmin) {
      const holiday = await OfficeHoliday.findOneAndUpdate(
        { locationId: auth.context.locationId, date },
        {
          organizationId: auth.context.organizationId,
          locationId: auth.context.locationId,
          date,
          title,
          note,
          isActive: true,
          createdByMembershipId: auth.context.membershipId,
          updatedByMembershipId: auth.context.membershipId,
          removedAt: undefined,
          removedByMembershipId: undefined,
        },
        { new: true, upsert: true, setDefaultsOnInsert: true },
      );
      await writeAuditLog({
        organizationId: auth.context.organizationId,
        locationId: auth.context.locationId,
        actorMembershipId: auth.context.membershipId,
        actorUserId: auth.session.user.id,
        action: "holiday.approved",
        targetType: "OfficeHoliday",
        targetId: holiday._id,
        after: serializeHoliday(holiday),
      });
      await notifyActiveWorkspaceMembers({
        organizationId: auth.context.organizationId,
        locationId: auth.context.locationId,
        excludeMembershipIds: [auth.context.membershipId],
        sourceType: "office_holiday",
        sourceId: holiday._id,
        title: "Office holiday added",
        message: `${title} was added for ${date}.`,
        href: "/calendar?tab=holidays",
      });
      return NextResponse.json({ holiday: serializeHoliday(holiday), status: "approved" }, { status: 201 });
    }

    const request = await HolidayChangeRequest.create({
      organizationId: auth.context.organizationId,
      locationId: auth.context.locationId,
      action: "create",
      status: "pending",
      date,
      title,
      note,
      requestedByMembershipId: auth.context.membershipId,
    });
    await notifyManagers({
      organizationId: auth.context.organizationId,
      locationId: auth.context.locationId,
      excludeMembershipIds: [auth.context.membershipId],
      ownersOnly: true,
      sourceType: "holiday_request",
      sourceId: request._id,
      title: "Holiday approval needed",
      message: `${auth.session.user.name ?? "A manager"} requested ${title} for ${date}.`,
      href: "/inbox",
    });
    return NextResponse.json({ request: serializeRequest(request), status: "pending" }, { status: 202 });
  } catch (error: unknown) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to save office holiday.") }, { status: 500 });
  }
}
