import { DefaultSession } from "next-auth";
import { IntendedRole, UserRole } from "./index";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: UserRole;
      intendedRole?: IntendedRole | null;
      systemRole?: UserRole | null;
      effectiveRole?: UserRole;
      organizationId: string | null;
      locationId: string | null;
      activeMembershipId?: string | null;
      membershipStatus?: "active" | "pending" | "rejected" | "deactivated" | "legacy" | null;
      isSupermanager?: boolean;
    } & DefaultSession["user"];
  }

  interface User {
    role: UserRole;
    intendedRole?: IntendedRole | null;
    systemRole?: UserRole | null;
    effectiveRole?: UserRole;
    organizationId: string | null;
    locationId: string | null;
    activeMembershipId?: string | null;
    membershipStatus?: "active" | "pending" | "rejected" | "deactivated" | "legacy" | null;
    isSupermanager?: boolean;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    role: UserRole;
    intendedRole?: IntendedRole | null;
    systemRole?: UserRole | null;
    effectiveRole?: UserRole;
    organizationId: string | null;
    locationId: string | null;
    activeMembershipId?: string | null;
    membershipStatus?: "active" | "pending" | "rejected" | "deactivated" | "legacy" | null;
    isSupermanager?: boolean;
  }
}
