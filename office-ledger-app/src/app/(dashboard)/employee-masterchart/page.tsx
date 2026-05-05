import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import EmployeeMasterchartClient from "@/components/dashboard/manager/EmployeeMasterchartClient";

export default async function EmployeeMasterchartPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  const role = session.user.effectiveRole ?? session.user.role;
  if (!session.user.activeMembershipId && role !== "superadmin") redirect("/setup-office");
  if (role === "superadmin") redirect("/superadmin-dashboard");
  if (role === "employee") redirect("/employee-dashboard");
  return <EmployeeMasterchartClient />;
}
