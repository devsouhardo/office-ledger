import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import DashboardHome from "@/components/dashboard/DashboardHome";
import { authOptions } from "@/lib/auth";

export default async function EmployeeDashboardPage() {
  const session = await getServerSession(authOptions);

  if (!session) {
    redirect("/login");
  }

  if (session.user.role !== "employee") {
    redirect("/manager-dashboard");
  }

  return <DashboardHome />;
}