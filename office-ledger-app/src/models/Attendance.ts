import mongoose, { Document, Schema } from "mongoose";

export interface IAttendanceDocument extends Document {
  _id: mongoose.Types.ObjectId;
  locationId: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  userName: string;
  date: string;
  status: "present" | "late" | "remote" | "on_leave" | "absent";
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
    locationId: { type: Schema.Types.ObjectId, ref: "Location", required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    userName: { type: String, required: true },
    date: { type: String, required: true, index: true },
    status: {
      type: String,
      enum: ["present", "late", "remote", "on_leave", "absent"],
      required: true,
    },
    leaveType: {
      type: String,
      enum: ["paid", "sick", "casual", "unpaid"],
    },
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

export const Attendance =
  mongoose.models.Attendance || mongoose.model<IAttendanceDocument>("Attendance", AttendanceSchema);
