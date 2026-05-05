import mongoose, { Schema, Document } from "mongoose";
import { IUser } from "@/types";

export interface IUserDocument extends Omit<IUser, "_id" | "createdAt" | "organizationId" | "locationId" | "activeMembershipId">, Document {
  _id: mongoose.Types.ObjectId;
  organizationId?: mongoose.Types.ObjectId;
  locationId?: mongoose.Types.ObjectId;
  activeMembershipId?: mongoose.Types.ObjectId;
  createdAt: Date;
}

const UserSchema = new Schema<IUserDocument>(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true },
    // Legacy compatibility: employment fields remain optional during the Membership migration.
    employeeId: { type: String, trim: true, uppercase: true, sparse: true },
    role: { type: String, enum: ["superadmin", "manager", "employee"], default: "employee" },
    isActive: { type: Boolean, default: true, index: true },
    intendedRole: { type: String, enum: ["manager", "employee"] },
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization" },
    locationId: { type: Schema.Types.ObjectId, ref: "Location" },
    activeMembershipId: { type: Schema.Types.ObjectId, ref: "Membership" },
    designation: { type: String, trim: true },
    department: { type: String, trim: true },
    phone: { type: String, trim: true },
    joiningDate: { type: Date },
    effectiveStart: { type: Date },
  },
  { timestamps: true },
);

export const User = mongoose.models.User || mongoose.model<IUserDocument>("User", UserSchema);
