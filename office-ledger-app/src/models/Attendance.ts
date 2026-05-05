import mongoose, { Document, Schema } from "mongoose";

export interface IAttendanceDocument extends Document {
  _id: mongoose.Types.ObjectId;
  organizationId?: mongoose.Types.ObjectId;
  locationId: mongoose.Types.ObjectId;
  membershipId?: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  userName: string;
  date: string;
  status: "present" | "late" | "remote" | "on_leave" | "absent";
  remoteApprovalStatus?: "not_required" | "pending" | "approved" | "rejected";
  remoteReviewNote?: string;
  remoteReviewedByMembershipId?: mongoose.Types.ObjectId;
  remoteReviewedAt?: Date;
  lateReason?: string;
  lateExcuseStatus?: "none" | "pending" | "excused" | "kept_late";
  lateReviewedByMembershipId?: mongoose.Types.ObjectId;
  lateReviewedAt?: Date;
  lateReviewNote?: string;
  leaveType?: "paid" | "sick" | "casual" | "unpaid";
  checkIn?: Date;
  checkOut?: Date;
  note?: string;
  managerApproved: boolean;
  isEarlyLeave: boolean;
  earlyLeaveReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

const AttendanceSchema = new Schema<IAttendanceDocument>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: "Organization", index: true },
    locationId: { type: Schema.Types.ObjectId, ref: "Location", required: true, index: true },
    membershipId: { type: Schema.Types.ObjectId, ref: "Membership", index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    userName: { type: String, required: true },
    date: { type: String, required: true, index: true },
    status: { type: String, enum: ["present", "late", "remote", "on_leave", "absent"], required: true },
    remoteApprovalStatus: { type: String, enum: ["not_required", "pending", "approved", "rejected"] },
    remoteReviewNote: { type: String, trim: true },
    remoteReviewedByMembershipId: { type: Schema.Types.ObjectId, ref: "Membership" },
    remoteReviewedAt: { type: Date },
    lateReason: { type: String, trim: true },
    lateExcuseStatus: { type: String, enum: ["none", "pending", "excused", "kept_late"], default: "none" },
    lateReviewedByMembershipId: { type: Schema.Types.ObjectId, ref: "Membership" },
    lateReviewedAt: { type: Date },
    lateReviewNote: { type: String, trim: true },
    leaveType: { type: String, enum: ["paid", "sick", "casual", "unpaid"] },
    checkIn: { type: Date },
    checkOut: { type: Date },
    note: { type: String },
    managerApproved: { type: Boolean, default: true },
    isEarlyLeave: { type: Boolean, default: false },
    earlyLeaveReason: { type: String },
  },
  { timestamps: true },
);

AttendanceSchema.index({ locationId: 1, userId: 1, date: 1 }, { unique: true });
AttendanceSchema.index({ membershipId: 1, date: 1 });
AttendanceSchema.index({ organizationId: 1, locationId: 1, date: 1 });

export const Attendance = mongoose.models.Attendance || mongoose.model<IAttendanceDocument>("Attendance", AttendanceSchema);
