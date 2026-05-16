import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/db";
import { resolveMembershipContext } from "@/lib/membership-context";
import { User } from "@/models/User";

export const authOptions: NextAuthOptions = {
  session: {
    strategy: "jwt",
    maxAge: 8 * 60 * 60,
    updateAge: 60 * 60,
  },
  jwt: {
    maxAge: 8 * 60 * 60,
  },
  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        try {
          if (!credentials?.email || !credentials?.password) return null;

          await connectDB();
          const user = await User.findOne({ email: credentials.email.toLowerCase().trim() });
          if (!user?.password) return null;

          if (user.isActive === false) {
            throw new Error("This account is inactive. Contact your organization manager.");
          }

          const isValid = await bcrypt.compare(credentials.password, user.password);
          if (!isValid) return null;

          const isSuperadmin = user.role === "superadmin";
          const membershipContext = await resolveMembershipContext({
            userId: user._id,
            activeMembershipId: user.activeMembershipId,
            legacyOrganizationId: user.organizationId,
            legacyLocationId: user.locationId,
            isSuperadmin,
          });

          const effectiveRole = isSuperadmin ? "superadmin" : membershipContext.role ?? "employee";

          return {
            id: user._id.toString(),
            name: user.name,
            email: user.email,
            role: effectiveRole,
            intendedRole: null,
            systemRole: isSuperadmin ? "superadmin" : null,
            effectiveRole,
            activeMembershipId: membershipContext.status === "active" ? membershipContext.membershipId : null,
            organizationId: membershipContext.status === "active" ? membershipContext.organizationId : null,
            locationId: membershipContext.status === "active" ? membershipContext.locationId : null,
            membershipStatus: membershipContext.status ?? null,
            isSupermanager: membershipContext.isSupermanager,
          };
        } catch (error) {
          if (error instanceof Error && error.message.includes("inactive")) throw error;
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
        token.organizationId = user.organizationId ?? null;
        token.locationId = user.locationId ?? null;
        token.membershipStatus = user.membershipStatus ?? null;
        token.isSupermanager = Boolean(user.isSupermanager);
        token.id = user.id;
      }

      if (trigger === "update" && session) {
        if (session.organizationId !== undefined) token.organizationId = session.organizationId;
        if (session.locationId !== undefined) token.locationId = session.locationId;
        if (session.activeMembershipId !== undefined) token.activeMembershipId = session.activeMembershipId;
        if (session.membershipStatus !== undefined) token.membershipStatus = session.membershipStatus;
        if (session.isSupermanager !== undefined) token.isSupermanager = Boolean(session.isSupermanager);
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
        session.user.organizationId = token.organizationId ?? null;
        session.user.locationId = token.locationId ?? null;
        session.user.membershipStatus = token.membershipStatus ?? null;
        session.user.isSupermanager = Boolean(token.isSupermanager);
        session.user.id = token.id;
      }
      return session;
    },
  },
  pages: { signIn: "/login" },
  secret: process.env.NEXTAUTH_SECRET,
};
