import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import {
  buildPagination,
  DEFAULT_MANAGER_REPORT_PAGE_SIZE,
  escapeRegex,
  normalizeFilterValue,
  normalizeTextField,
  parsePositiveInt,
} from "@/lib/manager-reporting";
import { User } from "@/models/User";

function isManagerRole(role?: string | null) {
  return role === "manager" || role === "superadmin";
}

function asSortedOptions(values: unknown[]) {
  return values
    .map((value) => (typeof value === "string" ? value.trim() : ""))
    .filter(Boolean)
    .sort((left, right) => left.localeCompare(right));
}

export async function GET(request: NextRequest) {
  try {
    const session = await getServerSession(authOptions);

    if (!session?.user.locationId || !isManagerRole(session.user.role)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const searchParams = request.nextUrl.searchParams;
    const page = parsePositiveInt(searchParams.get("page"), 1, { min: 1 });
    const pageSize = parsePositiveInt(searchParams.get("pageSize"), DEFAULT_MANAGER_REPORT_PAGE_SIZE, {
      min: 5,
      max: 100,
    });
    const skip = (page - 1) * pageSize;
    const search = searchParams.get("search")?.trim() ?? "";
    const department = normalizeFilterValue(searchParams.get("department"));
    const designation = normalizeFilterValue(searchParams.get("designation"));

    await connectDB();

    const baseQuery: Record<string, unknown> = {
      locationId: session.user.locationId,
      role: "employee",
      isActive: { $ne: false },
    };
    const query: Record<string, unknown> = { ...baseQuery };

    if (department) {
      query.department = { $regex: `^${escapeRegex(department)}$`, $options: "i" };
    }

    if (designation) {
      query.designation = { $regex: `^${escapeRegex(designation)}$`, $options: "i" };
    }

    if (search) {
      const regex = new RegExp(escapeRegex(search), "i");
      query.$or = [
        { employeeId: regex },
        { name: regex },
        { email: regex },
        { designation: regex },
        { department: regex },
        { phone: regex },
      ];
    }

    const [employees, totalItems, totalEmployees, departments, designations] = await Promise.all([
      User.find(query)
        .select("employeeId name designation department joiningDate createdAt phone email")
        .sort({ name: 1, employeeId: 1 })
        .skip(skip)
        .limit(pageSize)
        .lean(),
      User.countDocuments(query),
      User.countDocuments(baseQuery),
      User.distinct("department", baseQuery),
      User.distinct("designation", baseQuery),
    ]);

    return NextResponse.json({
      data: employees.map((employee) => ({
        userId: employee._id.toString(),
        employeeId: employee.employeeId,
        name: employee.name,
        designation: normalizeTextField(employee.designation),
        department: normalizeTextField(employee.department),
        joiningDate: employee.joiningDate
          ? new Date(employee.joiningDate).toISOString()
          : employee.createdAt
            ? new Date(employee.createdAt).toISOString()
            : null,
        contactNumber: normalizeTextField(employee.phone),
        email: employee.email,
      })),
      filters: {
        departments: asSortedOptions(departments),
        designations: asSortedOptions(designations),
      },
      pagination: buildPagination(page, pageSize, totalItems),
      summary: {
        totalEmployees,
        filteredEmployees: totalItems,
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to load employee masterchart";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
