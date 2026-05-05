/* eslint-disable @typescript-eslint/no-require-imports */
/*
 * Idempotent migration helper for the Membership redesign.
 * Run on a copied/staging database first:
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
    isSupermanager: Boolean,
    employeeId: String,
    department: String,
    designation: String,
    joiningDate: Date,
    employmentType: String,
    createdByMembershipId: mongoose.Schema.Types.ObjectId,
    approvedByMembershipId: mongoose.Schema.Types.ObjectId,
    approvedAt: Date,
    rejectedByMembershipId: mongoose.Schema.Types.ObjectId,
    rejectedAt: Date,
    deactivatedByMembershipId: mongoose.Schema.Types.ObjectId,
    deactivatedAt: Date,
    deactivationReason: String,
  },
  { timestamps: true, collection: "memberships" },
);

membershipSchema.index({ userId: 1, locationId: 1 }, { unique: true });
membershipSchema.index({ organizationId: 1, locationId: 1, status: 1 });
membershipSchema.index({ organizationId: 1, locationId: 1, role: 1 });
membershipSchema.index({ organizationId: 1, locationId: 1, employeeId: 1 });
membershipSchema.index(
  { organizationId: 1, isSupermanager: 1, status: 1 },
  { partialFilterExpression: { role: "manager", isSupermanager: true, status: "active" } },
);

function normalizeStatus(status) {
  if (status === "left" || status === "inactive") return "deactivated";
  if (status === "rejected" || status === "pending" || status === "active" || status === "deactivated") return status;
  return "active";
}

async function dropIfExists(collection, indexName) {
  try {
    await collection.dropIndex(indexName);
    console.log(`Dropped old index ${indexName}.`);
  } catch {
    console.log(`Index ${indexName} not present, continuing.`);
  }
}

async function main() {
  await mongoose.connect(mongoUri);
  const User = mongoose.models.User || mongoose.model("User", userSchema);
  const Membership = mongoose.models.Membership || mongoose.model("Membership", membershipSchema);

  // Old versions may have global/per-organization employeeId unique indexes. Employee IDs now warn only.
  await dropIfExists(User.collection, "employeeId_1");
  await dropIfExists(Membership.collection, "organizationId_1_employeeId_1");
  await dropIfExists(Membership.collection, "organizationId_1_locationId_1_employeeId_1");

  const existingMemberships = await Membership.find({}).select("_id status isSupermanager role organizationId locationId userId");
  for (const membership of existingMemberships) {
    const normalized = normalizeStatus(membership.status);
    const update = {};
    if (membership.status !== normalized) update.status = normalized;
    if (membership.isSupermanager === undefined) update.isSupermanager = false;
    if (Object.keys(update).length) await Membership.updateOne({ _id: membership._id }, { $set: update });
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
      status: normalizeStatus(existing?.status ?? "active"),
      isSupermanager: Boolean(existing?.isSupermanager),
      employeeId: user.employeeId || existing?.employeeId || undefined,
      department: user.department || existing?.department || undefined,
      designation: user.designation || existing?.designation || undefined,
      joiningDate: user.joiningDate || existing?.joiningDate || undefined,
      employmentType: user.employmentType || existing?.employmentType || undefined,
      approvedAt: existing?.approvedAt || (user.role === "manager" ? new Date() : undefined),
    };

    const membership = existing
      ? await Membership.findByIdAndUpdate(existing._id, { $set: payload }, { new: true })
      : await Membership.create(payload);

    if (membership.status === "active") {
      user.activeMembershipId = membership._id;
      await user.save();
    }

    if (existing) updated += 1;
    else created += 1;
  }

  // Ensure every organization has at least one active organization owner-level manager.
  const organizations = await Membership.distinct("organizationId", { status: "active", role: "manager" });
  let ownerAssigned = 0;
  for (const organizationId of organizations) {
    const hasOwner = await Membership.exists({ organizationId, status: "active", role: "manager", isSupermanager: true });
    if (hasOwner) continue;
    const firstManager = await Membership.findOne({ organizationId, status: "active", role: "manager" }).sort({ createdAt: 1 });
    if (firstManager) {
      firstManager.isSupermanager = true;
      await firstManager.save();
      ownerAssigned += 1;
    }
  }

  await Membership.syncIndexes();
  console.log(`Membership backfill complete. Created: ${created}. Updated: ${updated}. Owners assigned: ${ownerAssigned}.`);
  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error(error);
  await mongoose.disconnect();
  process.exit(1);
});
