import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";

const publicSignupRoles = new Set(["employee", "manager"]);

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Failed to register user";
}

export async function POST(req: Request) {
  try {
    const { name, email, password, role, intendedRole, phone } = await req.json();
    const normalizedName = typeof name === "string" ? name.trim() : "";
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const normalizedPassword = typeof password === "string" ? password : "";
    const requestedRole = typeof intendedRole === "string" ? intendedRole.trim() : typeof role === "string" ? role.trim() : "employee";
    const normalizedPhone = typeof phone === "string" ? phone.trim() : "";

    if (!normalizedName || !normalizedEmail || !normalizedPassword || !normalizedPhone) {
      return NextResponse.json({ error: "Name, email, phone number, and password are required" }, { status: 400 });
    }

    if (!publicSignupRoles.has(requestedRole)) {
      return NextResponse.json({ error: "Invalid account type" }, { status: 400 });
    }

    await connectDB();

    const existingUser = await User.findOne({ email: normalizedEmail }).select("_id").lean();
    if (existingUser) {
      return NextResponse.json({ error: "User with this email already exists" }, { status: 400 });
    }

    const hashedPassword = await bcrypt.hash(normalizedPassword, 12);

    const user = await User.create({
      name: normalizedName,
      email: normalizedEmail,
      password: hashedPassword,
      role: requestedRole,
      intendedRole: requestedRole,
      phone: normalizedPhone,
    });

    return NextResponse.json(
      {
        message: "User registered successfully",
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          intendedRole: user.intendedRole,
        },
      },
      { status: 201 },
    );
  } catch (error: unknown) {
    console.error("Registration error:", error);
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 });
  }
}
