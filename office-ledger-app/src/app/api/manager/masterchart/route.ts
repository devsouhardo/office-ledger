import { NextRequest, NextResponse } from "next/server";
import { requireManager } from "@/lib/membership-context";
import {
  buildPagination,
  DEFAULT_MANAGER_REPORT_PAGE_SIZE,
  escapeRegex,
  normalizeFilterValue,
  normalizeTextField,
  parsePositiveInt,
} from "@/lib/manager-reporting";
import { Membership } from "@/models/Membership";
import { User } from "@/models/User";
import { safeErrorMessage } from "@/lib/format";

function asSortedOptions(values: unknown[]) {
  return values.map((value) => (typeof value === "string" ? value.trim() : "")).filter(Boolean).sort((left, right) => left.localeCompare(right));
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireManager();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const searchParams = request.nextUrl.searchParams;
    const page = parsePositiveInt(searchParams.get("page"), 1, { min: 1 });
    const pageSize = parsePositiveInt(searchParams.get("pageSize"), DEFAULT_MANAGER_REPORT_PAGE_SIZE, { min: 5, max: 100 });
    const skip = (page - 1) * pageSize;
    const search = searchParams.get("search")?.trim() ?? "";
    const department = normalizeFilterValue(searchParams.get("department"));
    const designation = normalizeFilterValue(searchParams.get("designation"));
    const status = normalizeFilterValue(searchParams.get("status"));

    const baseQuery: Record<string, unknown> = {
      organizationId: auth.context.organizationId,
      locationId: auth.context.locationId,
      status: status && ["active", "pending", "rejected", "deactivated"].includes(status) ? status : "active",
    };
    if (!auth.context.isSupermanager && status === "deactivated") return NextResponse.json({ error: "Only the organization owner can view deactivated members." }, { status: 403 });
    const query: Record<string, unknown> = { ...baseQuery };
    if (department) query.department = { $regex: `^${escapeRegex(department)}$`, $options: "i" };
    if (designation) query.designation = { $regex: `^${escapeRegex(designation)}$`, $options: "i" };

    const allMatchingByMembership = await Membership.find(query).select("_id userId employeeId department designation joiningDate role status isSupermanager createdAt").lean();
    const userIds = allMatchingByMembership.map((membership) => membership.userId);
    const users = await User.find({ _id: { $in: userIds }, isActive: { $ne: false } }).select("name email phone").lean();
    const userMap = new Map(users.map((user) => [user._id.toString(), user]));

    let rows = allMatchingByMembership.map((membership) => {
      const user = userMap.get(membership.userId.toString());
      return {
        membership,
        user,
        searchable: [membership.employeeId, membership.department, membership.designation, user?.name, user?.email, user?.phone, membership.role, membership.status].filter(Boolean).join(" "),
      };
    }).filter((row) => row.user);

    if (search) {
      const regex = new RegExp(escapeRegex(search), "i");
      rows = rows.filter((row) => regex.test(row.searchable));
    }

    rows.sort((left, right) => (left.user?.name ?? "").localeCompare(right.user?.name ?? "") || (left.membership.employeeId ?? "").localeCompare(right.membership.employeeId ?? ""));

    const totalItems = rows.length;
    const pagedRows = rows.slice(skip, skip + pageSize);
    const departments = await Membership.distinct("department", baseQuery);
    const designations = await Membership.distinct("designation", baseQuery);

    return NextResponse.json({
      data: pagedRows.map(({ membership, user }) => ({
        membershipId: membership._id.toString(),
        userId: user!._id.toString(),
        employeeId: membership.employeeId || "—",
        name: user!.name,
        designation: normalizeTextField(membership.designation),
        department: normalizeTextField(membership.department),
        joiningDate: membership.joiningDate ? new Date(membership.joiningDate).toISOString() : membership.createdAt ? new Date(membership.createdAt).toISOString() : null,
        contactNumber: normalizeTextField(user!.phone),
        email: user!.email,
        role: membership.role,
        status: membership.status,
        isSupermanager: Boolean(membership.isSupermanager),
      })),
      filters: { departments: asSortedOptions(departments), designations: asSortedOptions(designations) },
      pagination: buildPagination(page, pageSize, totalItems),
      summary: { totalEmployees: allMatchingByMembership.length, filteredEmployees: totalItems },
    });
  } catch (error) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to load employees.") }, { status: 500 });
  }
}
