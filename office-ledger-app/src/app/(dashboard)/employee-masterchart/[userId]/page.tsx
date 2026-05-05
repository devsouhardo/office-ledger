import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import EmployeeProfileClient from "@/components/dashboard/manager/EmployeeProfileClient";

export default async function EmployeeProfilePage({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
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

  const { userId } = await params;

  return <EmployeeProfileClient userId={userId} />;
}
