import { NextResponse } from "next/server";
import { requireManager } from "@/lib/membership-context";
import { Location } from "@/models/Location";

function createInviteCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
}

async function createUniqueInviteCode() {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const code = createInviteCode();
    const existing = await Location.findOne({ inviteCode: code }).select("_id").lean();
    if (!existing) return code;
  }
  throw new Error("Could not generate a unique invite code. Please try again.");
}

export async function POST() {
  try {
    const auth = await requireManager();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const inviteCode = await createUniqueInviteCode();
    const location = await Location.findByIdAndUpdate(
      auth.context.locationId,
      { inviteCode },
      { new: true },
    );
    if (!location) return NextResponse.json({ error: "Workspace not found." }, { status: 404 });

    return NextResponse.json({ inviteCode: location.inviteCode });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to refresh invite code.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
