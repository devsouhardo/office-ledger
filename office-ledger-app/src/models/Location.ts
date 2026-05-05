import mongoose, { Schema, Document } from 'mongoose';
import { ILocation } from '@/types';

export interface ILocationDocument extends Omit<ILocation, '_id' | 'createdAt' | 'organizationId' | 'managerId'>, Document {
  _id: mongoose.Types.ObjectId;
  organizationId: mongoose.Types.ObjectId;
  managerId: mongoose.Types.ObjectId;
  createdAt: Date;
}

const LocationSchema = new Schema<ILocationDocument>(
  {
    organizationId: { type: Schema.Types.ObjectId, ref: 'Organization', required: true },
    name: { type: String, required: true },
    address: { type: String },
    timezone: { type: String, required: true, default: 'UTC' },
    officeStartTime: { type: String, default: '09:00' },
    officeEndTime: { type: String, default: '17:30' },
    lateThresholdMinutes: { type: Number, default: 15 },
    weekendDays: { type: [Number], default: [5, 6] },
    remoteWorkAllowed: { type: Boolean, default: true },
    remoteDaysPerWeek: { type: Number, default: 2 },
    requireManagerApproval: { type: Boolean, default: true },
    paidLeaveEnabled: { type: Boolean, default: false },
    paidSickLeavesPerYear: { type: Number, default: 0 },
    paidCasualLeavesPerYear: { type: Number, default: 0 },
    scheduledBreaks: {
      type: [
        new Schema(
          {
            id: { type: String, required: true },
            name: { type: String, required: true, trim: true },
            start: { type: String, required: true },
            end: { type: String, required: true },
            category: {
              type: String,
              enum: ['prayer', 'lunch', 'focus', 'other'],
              required: true,
            },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    managerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    inviteCode: { type: String, required: true, unique: true, uppercase: true, trim: true },
    capacity: { type: Number },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const Location = mongoose.models.Location || mongoose.model<ILocationDocument>('Location', LocationSchema);
