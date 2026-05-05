import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { upsertManagerMembership } from "@/lib/membership-sync";
import { Location } from "@/models/Location";
import { Membership } from "@/models/Membership";
import { Organization } from "@/models/Organization";
import { User } from "@/models/User";

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Provisioning failed";
}

function createInviteCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
}

async function createUniqueInviteCode(session: mongoose.ClientSession) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = createInviteCode();
    const existing = await Location.findOne({ inviteCode: code }).session(session).select("_id").lean();
    if (!existing) {
      return code;
    }
  }

  throw new Error("Failed to generate a unique invite code.");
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

export async function POST(req: Request) {
  const authSession = await getServerSession(authOptions);
  if (!authSession || authSession.user.role !== "superadmin") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const {
    organizationMode,
    organizationId,
    organizationName,
    billingEmail,
    managerName,
    managerEmail,
    managerPassword,
    managerEmployeeId,
    officeName,
    officeAddress,
    officeTimezone,
    officeCapacity,
  } = await req.json();

  const normalizedOrganizationMode = organizationMode === "new" ? "new" : "existing";
  const normalizedOrganizationId = normalizeOptionalObjectId(organizationId);
  const normalizedOrganizationName = typeof organizationName === "string" ? organizationName.trim() : "";
  const normalizedBillingEmail = typeof billingEmail === "string" ? billingEmail.trim().toLowerCase() : "";
  const normalizedManagerName = typeof managerName === "string" ? managerName.trim() : "";
  const normalizedManagerEmail = typeof managerEmail === "string" ? managerEmail.trim().toLowerCase() : "";
  const normalizedManagerPassword = typeof managerPassword === "string" ? managerPassword : "";
  const normalizedManagerEmployeeId = typeof managerEmployeeId === "string" ? managerEmployeeId.trim().toUpperCase() : "";
  const normalizedOfficeName = typeof officeName === "string" ? officeName.trim() : "";
  const normalizedOfficeAddress = typeof officeAddress === "string" ? officeAddress.trim() : "";
  const normalizedOfficeTimezone =
    typeof officeTimezone === "string" && officeTimezone.trim() ? officeTimezone.trim() : "UTC";
  const normalizedOfficeCapacity =
    typeof officeCapacity === "number" && Number.isFinite(officeCapacity) ? officeCapacity : 0;

  if (!normalizedManagerName || !normalizedManagerEmail || !normalizedManagerPassword || !normalizedManagerEmployeeId) {
    return NextResponse.json(
      { error: "Manager name, email, password, and employee ID are required." },
      { status: 400 },
    );
  }

  if (normalizedManagerPassword.length < 8) {
    return NextResponse.json({ error: "Manager password must be at least 8 characters." }, { status: 400 });
  }

  if (!normalizedOfficeName || !normalizedOfficeAddress) {
    return NextResponse.json({ error: "Office name and address are required." }, { status: 400 });
  }

  if (normalizedOrganizationMode === "existing") {
    if (normalizedOrganizationId === null) {
      return NextResponse.json({ error: "Organization id is invalid." }, { status: 400 });
    }

    if (!normalizedOrganizationId) {
      return NextResponse.json({ error: "Select an organization first." }, { status: 400 });
    }
  } else if (!normalizedOrganizationName || !normalizedBillingEmail) {
    return NextResponse.json(
      { error: "Organization name and billing email are required when creating a new organization." },
      { status: 400 },
    );
  }

  try {
    await connectDB();

    const connection = mongoose.connection;
    const dbSession = await connection.startSession();

    let responseBody:
      | {
          organization: {
            id: string;
            name: string;
            billingEmail: string;
            isActive: boolean;
          };
          manager: {
            id: string;
            name: string;
            email: string;
            employeeId: string;
            organizationId: string;
            locationId: string;
            createdAt: string;
          };
          location: {
            id: string;
            name: string;
            address: string;
            timezone: string;
            officeStartTime: string;
            officeEndTime: string;
            capacity: number;
            inviteCode: string;
            isActive: boolean;
            organizationId: string;
            managerId: string;
          };
        }
      | null = null;

    try {
      await dbSession.withTransaction(async () => {
        let organizationDoc;

        if (normalizedOrganizationMode === "existing") {
          organizationDoc = await Organization.findById(normalizedOrganizationId).session(dbSession);
          if (!organizationDoc) {
            throw new Error("Organization not found.");
          }
        } else {
          const duplicateOrganization = await Organization.findOne({ billingEmail: normalizedBillingEmail })
            .session(dbSession)
            .select("_id");
          if (duplicateOrganization) {
            throw new Error("An organization with this billing email already exists.");
          }

          organizationDoc = await new Organization({
            name: normalizedOrganizationName,
            billingEmail: normalizedBillingEmail,
          }).save({ session: dbSession });
        }

        const [duplicateManagerEmail, duplicateManagerEmployee, duplicateMembershipEmployee] = await Promise.all([
          User.findOne({ email: normalizedManagerEmail }).session(dbSession).select("_id"),
          User.findOne({
            organizationId: organizationDoc._id,
            employeeId: normalizedManagerEmployeeId,
          })
            .session(dbSession)
            .select("_id"),
          Membership.findOne({
            organizationId: organizationDoc._id,
            employeeId: normalizedManagerEmployeeId,
          })
            .session(dbSession)
            .select("_id"),
        ]);

        if (duplicateManagerEmail || duplicateManagerEmployee || duplicateMembershipEmployee) {
          throw new Error("A user with this email or employee ID already exists in this organization.");
        }

        const hashedPassword = await bcrypt.hash(normalizedManagerPassword, 12);
        const managerDoc = await new User({
          name: normalizedManagerName,
          email: normalizedManagerEmail,
          password: hashedPassword,
          employeeId: normalizedManagerEmployeeId,
          role: "manager",
          organizationId: organizationDoc._id,
        }).save({ session: dbSession });

        const inviteCode = await createUniqueInviteCode(dbSession);
        const locationDoc = await new Location({
          name: normalizedOfficeName,
          address: normalizedOfficeAddress,
          timezone: normalizedOfficeTimezone,
          capacity: normalizedOfficeCapacity,
          officeStartTime: "09:00",
          officeEndTime: "17:30",
          organizationId: organizationDoc._id,
          managerId: managerDoc._id,
          inviteCode,
        }).save({ session: dbSession });

        const membershipDoc = await upsertManagerMembership({
          userId: managerDoc._id,
          organizationId: organizationDoc._id,
          locationId: locationDoc._id,
          employeeId: normalizedManagerEmployeeId,
          actedByUserId: managerDoc._id,
          session: dbSession,
        });

        managerDoc.locationId = locationDoc._id;
        managerDoc.activeMembershipId = membershipDoc._id;
        await managerDoc.save({ session: dbSession });

        responseBody = {
          organization: {
            id: organizationDoc._id.toString(),
            name: organizationDoc.name,
            billingEmail: organizationDoc.billingEmail,
            isActive: organizationDoc.isActive,
          },
          manager: {
            id: managerDoc._id.toString(),
            name: managerDoc.name,
            email: managerDoc.email,
            employeeId: managerDoc.employeeId,
            organizationId: organizationDoc._id.toString(),
            locationId: locationDoc._id.toString(),
            createdAt: managerDoc.createdAt.toISOString(),
          },
          location: {
            id: locationDoc._id.toString(),
            name: locationDoc.name,
            address: locationDoc.address ?? "",
            timezone: locationDoc.timezone,
            officeStartTime: locationDoc.officeStartTime ?? "09:00",
            officeEndTime: locationDoc.officeEndTime ?? "17:30",
            capacity: locationDoc.capacity ?? 0,
            inviteCode: locationDoc.inviteCode,
            isActive: locationDoc.isActive,
            organizationId: organizationDoc._id.toString(),
            managerId: managerDoc._id.toString(),
          },
        };
      });
    } finally {
      await dbSession.endSession();
    }

    return NextResponse.json(responseBody, { status: 201 });
  } catch (error: unknown) {
    if (typeof error === "object" && error && "code" in error && error.code === 11000) {
      return NextResponse.json(
        { error: "A record with one of these unique fields already exists in this organization." },
        { status: 409 },
      );
    }

    const message = getErrorMessage(error);
    const status = /already exists/i.test(message) ? 409 : /not found/i.test(message) ? 404 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
