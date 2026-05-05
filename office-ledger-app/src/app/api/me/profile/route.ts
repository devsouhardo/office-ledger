import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { safeErrorMessage } from "@/lib/format";

export async function PATCH(req: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ error: "Please sign in to continue." }, { status: 401 });

    const body = await req.json();
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const phone = typeof body.phone === "string" ? body.phone.trim() : "";
    if (name.length < 2) return NextResponse.json({ error: "Name must be at least 2 characters." }, { status: 400 });

    await connectDB();
    const user = await User.findByIdAndUpdate(
      session.user.id,
      { $set: { name, phone: phone || undefined } },
      { new: true },
    ).select("name email phone");

    if (!user) return NextResponse.json({ error: "User account not found." }, { status: 404 });
    return NextResponse.json({ user: { id: user._id.toString(), name: user.name, email: user.email, phone: user.phone ?? "" } });
  } catch (error: unknown) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to update profile.") }, { status: 500 });
  }
}
