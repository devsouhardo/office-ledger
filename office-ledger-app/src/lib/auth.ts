import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/db";
import { resolveMembershipContext } from "@/lib/membership-context";
import { User } from "@/models/User";

export const authOptions: NextAuthOptions = {
  session: {
    strategy: "jwt",
  },
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        role: { label: "Role", type: "text" },
      },
      async authorize(credentials) {
        try {
          if (!credentials?.email || !credentials?.password) {
            return null;
          }

          await connectDB();
          const user = await User.findOne({ email: credentials.email.toLowerCase() });

          if (!user?.password) {
            return null;
          }

          if (user.isActive === false) {
            throw new Error("This employee account has been removed. Contact your manager.");
          }

          const isValid = await bcrypt.compare(credentials.password, user.password);
          if (!isValid) {
            return null;
          }

          const membershipContext = await resolveMembershipContext({
            userId: user._id,
            activeMembershipId: user.activeMembershipId,
            legacyOrganizationId: user.organizationId,
            legacyLocationId: user.locationId,
          });

          const effectiveRole = user.role === "superadmin" ? "superadmin" : membershipContext.role ?? user.role;

          if (credentials.role === "employee" && effectiveRole !== "employee") {
            throw new Error("Use an employee account for this login option.");
          }

          if (credentials.role === "manager" && !["manager", "superadmin"].includes(effectiveRole)) {
            throw new Error("Use a manager account for this login option.");
          }

          return {
            id: user._id.toString(),
            name: user.name,
            email: user.email,
            role: effectiveRole,
            intendedRole: user.intendedRole ?? (user.role === "manager" || user.role === "employee" ? user.role : null),
            systemRole: user.role === "superadmin" ? "superadmin" : null,
            effectiveRole,
            activeMembershipId: membershipContext.membershipId,
            organizationId: membershipContext.organizationId,
            locationId: membershipContext.locationId,
          };
        } catch (error) {
          if (
            error instanceof Error &&
            (error.message.startsWith("Use ") || error.message.includes("account has been removed"))
          ) {
            throw error;
          }

          return null;
        }
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.role = user.role;
        token.intendedRole = user.intendedRole ?? null;
        token.systemRole = user.systemRole ?? null;
        token.effectiveRole = user.effectiveRole ?? user.role;
        token.activeMembershipId = user.activeMembershipId ?? null;
        token.organizationId = user.organizationId;
        token.locationId = user.locationId;
        token.id = user.id;
      }

      if (trigger === "update" && session) {
        if (session.organizationId !== undefined) token.organizationId = session.organizationId;
        if (session.locationId !== undefined) token.locationId = session.locationId;
        if (session.activeMembershipId !== undefined) token.activeMembershipId = session.activeMembershipId;
        if (session.role) token.role = session.role;
        if (session.effectiveRole) token.effectiveRole = session.effectiveRole;
        if (session.name) token.name = session.name;
      }

      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.role = token.role;
        session.user.intendedRole = token.intendedRole ?? null;
        session.user.systemRole = token.systemRole ?? null;
        session.user.effectiveRole = token.effectiveRole ?? token.role;
        session.user.activeMembershipId = token.activeMembershipId ?? null;
        session.user.organizationId = token.organizationId;
        session.user.locationId = token.locationId;
        session.user.id = token.id;
      }

      return session;
    },
  },
  pages: {
    signIn: "/login",
  },
  secret: process.env.NEXTAUTH_SECRET,
};
