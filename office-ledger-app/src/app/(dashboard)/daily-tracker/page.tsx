import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import DailyTrackerClient from "@/components/dashboard/manager/DailyTrackerClient";

export default async function DailyTrackerPage() {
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

  return <DailyTrackerClient />;
}