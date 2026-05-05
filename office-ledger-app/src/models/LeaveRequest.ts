import mongoose, { Document, Schema } from "mongoose";

export type LeaveRequestKind = "full_day_leave" | "half_day_request";
export type LeaveRequestStatus = "pending" | "approved" | "rejected";

export interface ILeaveRequestDocument extends Document {
  _id: mongoose.Types.ObjectId;
  membershipId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  organizationId: mongoose.Types.ObjectId;
  locationId: mongoose.Types.ObjectId;
  requestKind: LeaveRequestKind;
  leaveType?: "sick" | "casual";
  startDate?: string;
  endDate?: string;
  date?: string;
  halfDayPeriod?: "first_half" | "second_half";
  requestedDays: number;
  affectsLeaveBalance: boolean;
  reason: string;
  status: LeaveRequestStatus;
  isRetroactive: boolean;
  reviewedByMembershipId?: mongoose.Types.ObjectId;
  reviewedAt?: Date;
  reviewNote?: string;
  createdAt: Date;
  updatedAt: Date;
}

const LeaveRequestSchema = new Schema<ILeaveRequestDocument>(
  {
    membershipId: { type: Schema.Types.ObjectId, ref: "Membership", required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", required: true, index: true },
    locationId: { type: Schema.Types.ObjectId, ref: "Location", required: true, index: true },
    requestKind: { type: String, enum: ["full_day_leave", "half_day_request"], required: true, index: true },
    leaveType: { type: String, enum: ["sick", "casual"] },
    startDate: { type: String, index: true },
    endDate: { type: String, index: true },
    date: { type: String, index: true },
    halfDayPeriod: { type: String, enum: ["first_half", "second_half"] },
    requestedDays: { type: Number, required: true, min: 0 },
    affectsLeaveBalance: { type: Boolean, required: true, default: true },
    reason: { type: String, required: true, trim: true },
    status: { type: String, enum: ["pending", "approved", "rejected"], required: true, default: "pending", index: true },
    isRetroactive: { type: Boolean, default: false },
    reviewedByMembershipId: { type: Schema.Types.ObjectId, ref: "Membership" },
    reviewedAt: { type: Date },
    reviewNote: { type: String, trim: true },
  },
  { timestamps: true },
);

LeaveRequestSchema.index({ membershipId: 1, status: 1, requestKind: 1 });
LeaveRequestSchema.index({ locationId: 1, status: 1, requestKind: 1 });
LeaveRequestSchema.index({ membershipId: 1, date: 1, requestKind: 1 });

export const LeaveRequest =
  mongoose.models.LeaveRequest || mongoose.model<ILeaveRequestDocument>("LeaveRequest", LeaveRequestSchema);
