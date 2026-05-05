import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { safeErrorMessage } from "@/lib/format";

export async function POST(req: Request) {
  try {
    const { name, email, password, phone } = await req.json();
    const normalizedName = typeof name === "string" ? name.trim() : "";
    const normalizedEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const normalizedPassword = typeof password === "string" ? password : "";
    const normalizedPhone = typeof phone === "string" ? phone.trim() : "";

    if (!normalizedName || !normalizedEmail || !normalizedPassword) {
      return NextResponse.json({ error: "Name, email, and password are required." }, { status: 400 });
    }

    await connectDB();

    const existingUser = await User.findOne({ email: normalizedEmail }).select("_id").lean();
    if (existingUser) {
      return NextResponse.json({ error: "An account with this email already exists." }, { status: 400 });
    }

    const hashedPassword = await bcrypt.hash(normalizedPassword, 12);

    const user = await User.create({
      name: normalizedName,
      email: normalizedEmail,
      password: hashedPassword,
      phone: normalizedPhone || undefined,
      role: "employee",
      intendedRole: undefined,
    });

    return NextResponse.json(
      {
        message: "Account created successfully.",
        user: { id: user._id, name: user.name, email: user.email },
      },
      { status: 201 },
    );
  } catch (error: unknown) {
    console.error("Registration error:", error);
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to create account.") }, { status: 500 });
  }
}
