import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import SuperadminManagerConsole from "@/components/dashboard/SuperadminManagerConsole";

export default async function SuperadminDashboardPage() {
  const session = await getServerSession(authOptions);

  if (!session) {
    redirect("/login");
  }

  if (session.user.role !== "superadmin") {
    redirect(session.user.role === "employee" ? "/employee-dashboard" : "/manager-dashboard");
  }

  return <SuperadminManagerConsole />;
}
