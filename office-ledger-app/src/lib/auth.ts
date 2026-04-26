import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { connectDB } from "@/lib/db";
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

          if (credentials.role === "employee" && user.role !== "employee") {
            throw new Error("Use an employee account for this login option.");
          }

          if (credentials.role === "manager" && !["manager", "superadmin"].includes(user.role)) {
            throw new Error("Use a manager account for this login option.");
          }

          return {
            id: user._id.toString(),
            name: user.name,
            email: user.email,
            role: user.role,
            organizationId: user.organizationId?.toString() || null,
            locationId: user.locationId?.toString() || null,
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
        token.organizationId = user.organizationId;
        token.locationId = user.locationId;
        token.id = user.id;
      }

      if (trigger === "update" && session) {
        if (session.organizationId) token.organizationId = session.organizationId;
        if (session.locationId) token.locationId = session.locationId;
        if (session.role) token.role = session.role;
        if (session.name) token.name = session.name;
      }

      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.role = token.role;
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
