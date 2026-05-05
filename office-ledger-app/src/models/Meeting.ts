import mongoose, { Document, Schema } from "mongoose";

export interface IMeetingDocument extends Document {
  _id: mongoose.Types.ObjectId;
  locationId: mongoose.Types.ObjectId;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  description?: string;
  meetingLink?: string;
  organizerId: mongoose.Types.ObjectId;
  organizerName: string;
  conflictWithPrayer: boolean;
  conflictWithMeeting: boolean;
  audienceType?: "specific" | "all" | "employees" | "managers" | "department";
  attendeeMembershipIds?: mongoose.Types.ObjectId[];
  organizerMembershipId?: mongoose.Types.ObjectId;
  status?: "scheduled" | "cancelled";
  cancelledAt?: Date;
  cancelledByMembershipId?: mongoose.Types.ObjectId;
  updatedByMembershipId?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const MeetingSchema = new Schema<IMeetingDocument>(
  {
    locationId: { type: Schema.Types.ObjectId, ref: "Location", required: true, index: true },
    title: { type: String, required: true, trim: true },
    date: { type: String, required: true, index: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    description: { type: String, trim: true },
    meetingLink: { type: String, trim: true },
    organizerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    organizerName: { type: String, required: true, trim: true },
    conflictWithPrayer: { type: Boolean, default: false },
    conflictWithMeeting: { type: Boolean, default: false },
    audienceType: { type: String, enum: ["specific", "all", "employees", "managers", "department"], default: "all" },
    attendeeMembershipIds: [{ type: Schema.Types.ObjectId, ref: "Membership" }],
    organizerMembershipId: { type: Schema.Types.ObjectId, ref: "Membership" },
    status: { type: String, enum: ["scheduled", "cancelled"], default: "scheduled", index: true },
    cancelledAt: { type: Date },
    cancelledByMembershipId: { type: Schema.Types.ObjectId, ref: "Membership" },
    updatedByMembershipId: { type: Schema.Types.ObjectId, ref: "Membership" },
  },
  { timestamps: true },
);

MeetingSchema.index({ locationId: 1, date: 1, startTime: 1 });

export const Meeting =
  mongoose.models.Meeting || mongoose.model<IMeetingDocument>("Meeting", MeetingSchema);
