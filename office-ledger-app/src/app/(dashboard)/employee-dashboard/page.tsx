import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import DashboardHome from "@/components/dashboard/DashboardHome";
import { authOptions } from "@/lib/auth";

export default async function EmployeeDashboardPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  const role = session.user.effectiveRole ?? session.user.role;
  if (!session.user.activeMembershipId) redirect("/setup-office");
  if (role !== "employee") redirect("/manager-dashboard");
  return <DashboardHome />;
}
