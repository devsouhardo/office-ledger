export type UserRole = "superadmin" | "manager" | "employee";
export type IntendedRole = "manager" | "employee";
export type MembershipRole = "manager" | "employee";
export type MembershipStatus = "active" | "pending" | "rejected" | "deactivated";

export interface IUser {
  _id: string;
  name: string;
  email: string;
  password?: string;
  employeeId?: string;
  role: UserRole;
  isActive?: boolean;
  intendedRole?: IntendedRole;
  organizationId?: string;
  locationId?: string;
  activeMembershipId?: string;
  designation?: string;
  department?: string;
  phone?: string;
  joiningDate?: Date;
  effectiveStart?: Date;
  createdAt: Date;
}

export interface IOrganization {
  _id: string;
  name: string;
  billingEmail: string;
  ownerUserId?: string;
  isActive: boolean;
  createdAt: Date;
}

export interface ILocation {
  _id: string;
  organizationId: string;
  name: string;
  address?: string;
  timezone: string;
  officeStartTime?: string;
  officeEndTime?: string;
  lateThresholdMinutes?: number;
  weekendDays?: number[];
  remoteWorkAllowed?: boolean;
  remoteDaysPerWeek?: number;
  requireManagerApproval?: boolean;
  paidLeaveEnabled?: boolean;
  paidSickLeavesPerYear?: number;
  paidCasualLeavesPerYear?: number;
  scheduledBreaks?: {
    id: string;
    name: string;
    start: string;
    end: string;
    category: "prayer" | "lunch" | "focus" | "other";
  }[];
  managerId: string;
  inviteCode: string;
  capacity?: number;
  isActive: boolean;
  createdAt: Date;
}

export interface IMembership {
  _id: string;
  userId: string;
  organizationId: string;
  locationId: string;
  role: MembershipRole;
  status: MembershipStatus;
  isSupermanager?: boolean;
  employeeId?: string;
  department?: string;
  designation?: string;
  joiningDate?: Date;
  employmentType?: string;
  createdBy?: string;
  approvedBy?: string;
  approvedAt?: Date;
  rejectedBy?: string;
  rejectedAt?: Date;
  deactivatedByMembershipId?: string;
  deactivatedAt?: Date;
  deactivationReason?: string;
  leftAt?: Date;
  createdAt: Date;
}

export interface ITask {
  _id: string;
  locationId: string;
  title: string;
  description?: string;
  priority: "low" | "medium" | "high" | "urgent";
  status: "backlog" | "todo" | "in_progress" | "done" | "blocked";
  deadline: string;
  assignedToName: string;
  assignedByName: string;
  createdAt: Date;
}

export interface IMeeting {
  _id: string;
  locationId: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  description?: string;
  meetingLink?: string;
  organizerId: string;
  organizerName: string;
  conflictWithPrayer: boolean;
  conflictWithMeeting: boolean;
  createdAt: Date;
}
