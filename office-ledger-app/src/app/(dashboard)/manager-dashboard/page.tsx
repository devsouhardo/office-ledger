import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import DashboardHome from "@/components/dashboard/DashboardHome";
import { authOptions } from "@/lib/auth";

export default async function ManagerDashboardPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  const role = session.user.effectiveRole ?? session.user.role;
  if (role === "superadmin") redirect("/superadmin-dashboard");
  if (role === "employee") redirect("/employee-dashboard");
  if (!session.user.activeMembershipId) redirect("/setup-office");
  return <DashboardHome />;
}
