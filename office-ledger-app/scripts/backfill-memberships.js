/* eslint-disable @typescript-eslint/no-require-imports */
/*
 * One-time migration helper for the Membership onboarding refactor.
 * Run manually on a branch/test database first:
 *   node scripts/backfill-memberships.js
 */
const mongoose = require("mongoose");
const { loadEnv } = require("./load-env.cjs");

loadEnv();

const mongoUri = process.env.MONGODB_URI;
if (!mongoUri) {
  console.error("Missing MONGODB_URI");
  process.exit(1);
}

const userSchema = new mongoose.Schema({}, { strict: false, collection: "users" });
const membershipSchema = new mongoose.Schema(
  {
    userId: mongoose.Schema.Types.ObjectId,
    organizationId: mongoose.Schema.Types.ObjectId,
    locationId: mongoose.Schema.Types.ObjectId,
    role: String,
    status: String,
    employeeId: String,
    department: String,
    designation: String,
    createdBy: mongoose.Schema.Types.ObjectId,
    approvedBy: mongoose.Schema.Types.ObjectId,
    approvedAt: Date,
  },
  { timestamps: true, collection: "memberships" },
);

membershipSchema.index({ userId: 1, locationId: 1 }, { unique: true });
membershipSchema.index(
  { organizationId: 1, employeeId: 1 },
  {
    unique: true,
    partialFilterExpression: { employeeId: { $type: "string", $exists: true, $gt: "" } },
  },
);

async function main() {
  await mongoose.connect(mongoUri);
  const User = mongoose.models.User || mongoose.model("User", userSchema);
  const Membership = mongoose.models.Membership || mongoose.model("Membership", membershipSchema);

  // Old schema had a global unique employeeId. The new model needs employeeId unique per organization.
  // Dropping may fail if the index does not exist, which is safe to ignore.
  try {
    await User.collection.dropIndex("employeeId_1");
    console.log("Dropped old global employeeId index from users.");
  } catch {
    console.log("No old global employeeId index to drop, continuing.");
  }

  const users = await User.find({ organizationId: { $exists: true }, locationId: { $exists: true } });
  let created = 0;
  let updated = 0;

  for (const user of users) {
    if (!user.organizationId || !user.locationId) continue;
    if (user.role === "superadmin") continue;

    const existing = await Membership.findOne({ userId: user._id, locationId: user.locationId });
    const payload = {
      userId: user._id,
      organizationId: user.organizationId,
      locationId: user.locationId,
      role: user.role === "manager" ? "manager" : "employee",
      status: "active",
      employeeId: user.employeeId || undefined,
      department: user.department || undefined,
      designation: user.designation || undefined,
      createdBy: user._id,
      approvedBy: user.role === "manager" ? user._id : undefined,
      approvedAt: user.role === "manager" ? new Date() : undefined,
    };

    const membership = existing
      ? await Membership.findByIdAndUpdate(existing._id, payload, { new: true })
      : await Membership.create(payload);

    user.activeMembershipId = membership._id;
    await user.save();

    if (existing) updated += 1;
    else created += 1;
  }

  console.log(`Membership backfill complete. Created: ${created}. Updated: ${updated}.`);
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await mongoose.disconnect();
  process.exit(1);
});
