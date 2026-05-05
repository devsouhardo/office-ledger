import mongoose, { Schema, Document } from "mongoose";

export type MembershipRole = "manager" | "employee";
export type MembershipStatus = "active" | "pending" | "rejected" | "deactivated";

export interface IMembershipDocument extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  organizationId: mongoose.Types.ObjectId;
  locationId: mongoose.Types.ObjectId;
  role: MembershipRole;
  status: MembershipStatus;
  isSupermanager: boolean;
  employeeId?: string;
  department?: string;
  designation?: string;
  joiningDate?: Date;
  employmentType?: string;
  createdByMembershipId?: mongoose.Types.ObjectId;
  createdBy?: mongoose.Types.ObjectId;
  approvedByMembershipId?: mongoose.Types.ObjectId;
  approvedBy?: mongoose.Types.ObjectId;
  approvedAt?: Date;
  rejectedByMembershipId?: mongoose.Types.ObjectId;
  rejectedBy?: mongoose.Types.ObjectId;
  rejectedAt?: Date;
  deactivatedByMembershipId?: mongoose.Types.ObjectId;
  deactivatedAt?: Date;
  deactivationReason?: string;
  leftAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const MembershipSchema = new Schema<IMembershipDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true, index: true },
    locationId: { type: Schema.Types.ObjectId, ref: "Location", required: true, index: true },
    role: { type: String, enum: ["manager", "employee"], required: true },
    status: {
      type: String,
      enum: ["active", "pending", "rejected", "deactivated"],
      default: "pending",
      index: true,
    },
    isSupermanager: { type: Boolean, default: false, index: true },
    employeeId: { type: String, trim: true, uppercase: true },
    department: { type: String, trim: true },
    designation: { type: String, trim: true },
    joiningDate: { type: Date },
    employmentType: { type: String, trim: true },
    createdByMembershipId: { type: Schema.Types.ObjectId, ref: "Membership" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User" },
    approvedByMembershipId: { type: Schema.Types.ObjectId, ref: "Membership" },
    approvedBy: { type: Schema.Types.ObjectId, ref: "User" },
    approvedAt: { type: Date },
    rejectedByMembershipId: { type: Schema.Types.ObjectId, ref: "Membership" },
    rejectedBy: { type: Schema.Types.ObjectId, ref: "User" },
    rejectedAt: { type: Date },
    deactivatedByMembershipId: { type: Schema.Types.ObjectId, ref: "Membership" },
    deactivatedAt: { type: Date },
    deactivationReason: { type: String, trim: true },
    leftAt: { type: Date },
  },
  { timestamps: true },
);

MembershipSchema.index(
  { userId: 1, locationId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ["pending", "active"] } },
  },
);
MembershipSchema.index({ organizationId: 1, locationId: 1, status: 1 });
MembershipSchema.index({ organizationId: 1, locationId: 1, role: 1 });
MembershipSchema.index({ organizationId: 1, locationId: 1, employeeId: 1, status: 1 });
MembershipSchema.index(
  { organizationId: 1, isSupermanager: 1, status: 1 },
  { partialFilterExpression: { role: "manager", isSupermanager: true, status: "active" } },
);

export const Membership =
  mongoose.models.Membership || mongoose.model<IMembershipDocument>("Membership", MembershipSchema);
