import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { getServerSession } from "next-auth/next";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { authOptions } from "@/lib/auth";

const assignableRoles = new Set(["employee", "manager", "superadmin"]);
const publicSignupRoles = new Set(["employee", "manager"]);

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Failed to register user";
}

function normalizeOptionalObjectId(value: unknown) {
  if (typeof value !== "string") {
    return undefined;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }

  return mongoose.Types.ObjectId.isValid(trimmed) ? trimmed : null;
}

function normalizeDateInput(value: unknown) {
  if (typeof value !== "string") {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return date;
}

export async function POST(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    const {
      name,
      email,
      password,
      employeeId,
      role,
      organizationId,
      locationId,
      designation,
      department,
      phone,
      joiningDate,
      effectiveStart,
    } = await req.json();
    const normalizedName = typeof name === "string" ? name.trim() : "";
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const normalizedPassword = typeof password === "string" ? password : "";
    const normalizedEmployeeId = typeof employeeId === "string" ? employeeId.trim() : "";
    const requestedRole = typeof role === "string" ? role.trim() : "employee";
    const normalizedOrganizationId = normalizeOptionalObjectId(organizationId);
    const normalizedLocationId = normalizeOptionalObjectId(locationId);
    const normalizedDesignation = typeof designation === "string" ? designation.trim() : "";
    const normalizedDepartment = typeof department === "string" ? department.trim() : "";
    const normalizedPhone = typeof phone === "string" ? phone.trim() : "";
    const normalizedJoiningDate = normalizeDateInput(joiningDate);
    const normalizedEffectiveStart = normalizeDateInput(effectiveStart);
    const isSuperadmin = session?.user.role === "superadmin";

    if (
      !normalizedName ||
      !normalizedEmail ||
      !normalizedPassword ||
      !normalizedEmployeeId ||
      !normalizedDesignation ||
      !normalizedDepartment ||
      !normalizedPhone ||
      !normalizedJoiningDate ||
      !normalizedEffectiveStart
    ) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    if (normalizedEffectiveStart < normalizedJoiningDate) {
      return NextResponse.json(
        { error: "Effective start cannot be earlier than the joining date." },
        { status: 400 },
      );
    }

    if (!assignableRoles.has(requestedRole)) {
      return NextResponse.json({ error: "Invalid role" }, { status: 400 });
    }

    if (normalizedOrganizationId === null || normalizedLocationId === null) {
      return NextResponse.json({ error: "Organization or location id is invalid" }, { status: 400 });
    }

    if (
      !isSuperadmin &&
      (!publicSignupRoles.has(requestedRole) || normalizedOrganizationId || normalizedLocationId)
    ) {
      return NextResponse.json(
        { error: "Public registration supports employee and manager accounts without workspace assignment." },
        { status: 403 },
      );
    }

    await connectDB();

    const existingUser = await User.findOne({
      $or: [{ email: normalizedEmail }, { employeeId: normalizedEmployeeId }],
    });

    if (existingUser) {
      return NextResponse.json({
        error: "User with this email or employee ID already exists",
      }, { status: 400 });
    }

    const hashedPassword = await bcrypt.hash(normalizedPassword, 12);
    const effectiveRole = isSuperadmin ? requestedRole : requestedRole;

    const user = await User.create({
      name: normalizedName,
      email: normalizedEmail,
      password: hashedPassword,
      employeeId: normalizedEmployeeId,
      role: effectiveRole,
      designation: normalizedDesignation,
      department: normalizedDepartment,
      phone: normalizedPhone,
      joiningDate: normalizedJoiningDate,
      effectiveStart: normalizedEffectiveStart,
      organizationId: isSuperadmin ? normalizedOrganizationId : undefined,
      locationId: isSuperadmin ? normalizedLocationId : undefined,
    });

    return NextResponse.json({
      message: "User registered successfully",
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      }
    }, { status: 201 });

  } catch (error: unknown) {
    console.error("Registration error:", error);
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
