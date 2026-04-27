import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import PerformanceIndexClient from "@/components/dashboard/manager/PerformanceIndexClient";

export default async function PerformanceIndexPage() {
  const session = await getServerSession(authOptions);

  if (!session) {
    redirect("/login");
  }

  if (session.user.role === "superadmin") {
    redirect("/superadmin-dashboard");
  }

  if (session.user.role === "employee") {
    redirect("/employee-dashboard");
  }

  return <PerformanceIndexClient />;
}
