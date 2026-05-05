import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { Membership } from "@/models/Membership";
import { Organization } from "@/models/Organization";
import { User } from "@/models/User";

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Manager request failed";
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

async function requireSuperadmin() {
  const session = await getServerSession(authOptions);

  if (!session || session.user.role !== "superadmin") {
    return null;
  }

  return session;
}

export async function GET() {
  try {
    const session = await requireSuperadmin();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await connectDB();

    const managers = await User.find({ role: "manager" })
      .select("name email employeeId organizationId locationId createdAt")
      .populate("organizationId", "name")
      .populate("locationId", "name")
      .sort({ createdAt: -1 })
      .lean();

    return NextResponse.json({
      managers: managers.map((manager) => ({
        id: manager._id.toString(),
        name: manager.name,
        email: manager.email,
        employeeId: manager.employeeId,
        organizationId:
          manager.organizationId &&
          typeof manager.organizationId === "object" &&
          "_id" in manager.organizationId
            ? manager.organizationId._id.toString()
            : null,
        organizationName:
          manager.organizationId &&
          typeof manager.organizationId === "object" &&
          "name" in manager.organizationId
            ? String(manager.organizationId.name)
            : "Unassigned",
        locationId:
          manager.locationId &&
          typeof manager.locationId === "object" &&
          "_id" in manager.locationId
            ? manager.locationId._id.toString()
            : null,
        workspaceName:
          manager.locationId &&
          typeof manager.locationId === "object" &&
          "name" in manager.locationId
            ? String(manager.locationId.name)
            : null,
        createdAt: manager.createdAt instanceof Date ? manager.createdAt.toISOString() : new Date().toISOString(),
      })),
    });
  } catch (error: unknown) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const session = await requireSuperadmin();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { name, email, password, employeeId, organizationId } = await req.json();
    const normalizedName = typeof name === "string" ? name.trim() : "";
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const normalizedPassword = typeof password === "string" ? password : "";
    const normalizedEmployeeId = typeof employeeId === "string" ? employeeId.trim().toUpperCase() : "";
    const normalizedOrganizationId = normalizeOptionalObjectId(organizationId);

    if (!normalizedName || !normalizedEmail || !normalizedPassword || !normalizedEmployeeId) {
      return NextResponse.json({ error: "Name, email, password, and employee ID are required." }, { status: 400 });
    }

    if (normalizedPassword.length < 8) {
      return NextResponse.json({ error: "Password must be at least 8 characters." }, { status: 400 });
    }

    if (normalizedOrganizationId === null) {
      return NextResponse.json({ error: "Organization id is invalid." }, { status: 400 });
    }

    if (!normalizedOrganizationId) {
      return NextResponse.json(
        { error: "Managers must be assigned to an organization during creation." },
        { status: 400 },
      );
    }

    await connectDB();

    const organizationExists = await Organization.exists({ _id: normalizedOrganizationId });
    if (!organizationExists) {
      return NextResponse.json({ error: "Organization not found." }, { status: 404 });
    }

    const [existingEmailUser, existingOrganizationUser, existingOrganizationMembership] = await Promise.all([
      User.findOne({ email: normalizedEmail }).select("_id"),
      User.findOne({
        organizationId: normalizedOrganizationId,
        employeeId: normalizedEmployeeId,
      }).select("_id"),
      Membership.findOne({
        organizationId: normalizedOrganizationId,
        employeeId: normalizedEmployeeId,
      }).select("_id"),
    ]);

    if (existingEmailUser || existingOrganizationUser || existingOrganizationMembership) {
      return NextResponse.json(
        { error: "A user with this email or employee ID already exists in this organization." },
        { status: 409 },
      );
    }

    const hashedPassword = await bcrypt.hash(normalizedPassword, 12);
    const manager = await User.create({
      name: normalizedName,
      email: normalizedEmail,
      password: hashedPassword,
      employeeId: normalizedEmployeeId,
      role: "manager",
      organizationId: normalizedOrganizationId,
    });

    return NextResponse.json({
      manager: {
        id: manager._id.toString(),
        name: manager.name,
        email: manager.email,
        employeeId: manager.employeeId,
        organizationId: manager.organizationId?.toString() ?? null,
        locationId: manager.locationId?.toString() ?? null,
        createdAt: manager.createdAt.toISOString(),
      },
    }, { status: 201 });
  } catch (error: unknown) {
    if (typeof error === "object" && error && "code" in error && error.code === 11000) {
      return NextResponse.json(
        { error: "A user with this email or employee ID already exists in this organization." },
        { status: 409 },
      );
    }

    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
