import mongoose, { Schema, Document } from "mongoose";
import { IOrganization } from "@/types";

export interface IOrganizationDocument extends Omit<IOrganization, "_id" | "createdAt" | "ownerUserId">, Document {
  _id: mongoose.Types.ObjectId;
  ownerUserId?: mongoose.Types.ObjectId;
  createdAt: Date;
}

const OrganizationSchema = new Schema<IOrganizationDocument>(
  {
    name: { type: String, required: true, trim: true },
    billingEmail: { type: String, required: true, unique: true, lowercase: true, trim: true },
    ownerUserId: { type: Schema.Types.ObjectId, ref: "User" },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export const Organization = mongoose.models.Organization || mongoose.model<IOrganizationDocument>("Organization", OrganizationSchema);
