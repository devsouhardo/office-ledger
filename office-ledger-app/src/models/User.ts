import mongoose, { Schema, Document } from 'mongoose';
import { IUser } from '@/types';

export interface IUserDocument extends Omit<IUser, '_id' | 'createdAt' | 'organizationId' | 'locationId'>, Document {
  _id: mongoose.Types.ObjectId;
  organizationId?: mongoose.Types.ObjectId;
  locationId?: mongoose.Types.ObjectId;
  createdAt: Date;
}

const UserSchema = new Schema<IUserDocument>(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    employeeId: { type: String, required: true, unique: true },
    role: { type: String, enum: ['superadmin', 'manager', 'employee'], default: 'employee' },
    isActive: { type: Boolean, default: true, index: true },
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization' },
    locationId: { type: Schema.Types.ObjectId, ref: 'Location' },
    designation: { type: String },
    department: { type: String },
    phone: { type: String },
    joiningDate: { type: Date },
    effectiveStart: { type: Date },
  },
  { timestamps: true }
);

export const User = mongoose.models.User || mongoose.model<IUserDocument>('User', UserSchema);
