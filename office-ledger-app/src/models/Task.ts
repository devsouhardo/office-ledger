import mongoose, { Document, Schema } from "mongoose";

export interface ITaskDocument extends Document {
  _id: mongoose.Types.ObjectId;
  locationId: mongoose.Types.ObjectId;
  title: string;
  description?: string;
  priority: "low" | "medium" | "high" | "urgent";
  status: "backlog" | "todo" | "in_progress" | "done" | "blocked";
  deadline: string;
  assignedToName: string;
  assignedByName: string;
  assignedToMembershipId?: mongoose.Types.ObjectId;
  assignedByMembershipId?: mongoose.Types.ObjectId;
  archivedAt?: Date;
  archivedByMembershipId?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const TaskSchema = new Schema<ITaskDocument>(
  {
    locationId: { type: Schema.Types.ObjectId, ref: "Location", required: true, index: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    priority: {
      type: String,
      enum: ["low", "medium", "high", "urgent"],
      required: true,
      default: "medium",
    },
    status: {
      type: String,
      enum: ["backlog", "todo", "in_progress", "done", "blocked"],
      required: true,
      default: "backlog",
    },
    deadline: { type: String, required: true },
    assignedToName: { type: String, required: true, trim: true, default: "Workspace team" },
    assignedByName: { type: String, required: true, trim: true },
    assignedToMembershipId: { type: Schema.Types.ObjectId, ref: "Membership", index: true },
    assignedByMembershipId: { type: Schema.Types.ObjectId, ref: "Membership" },
    archivedAt: { type: Date, index: true },
    archivedByMembershipId: { type: Schema.Types.ObjectId, ref: "Membership" },
  },
  { timestamps: true },
);

TaskSchema.index({ locationId: 1, status: 1, deadline: 1 });
TaskSchema.index({ locationId: 1, createdAt: -1 });

export const Task = mongoose.models.Task || mongoose.model<ITaskDocument>("Task", TaskSchema);
