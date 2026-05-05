import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { SectionCard } from "@/components/app/ui";
import PerformanceIndexClient from "@/components/dashboard/manager/PerformanceIndexClient";

export default async function PerformanceIndexPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  const role = session.user.effectiveRole ?? session.user.role;
  if (!session.user.activeMembershipId && role !== "superadmin") redirect("/setup-office");
  if (role === "superadmin") redirect("/superadmin-dashboard");
  if (role === "employee") redirect("/employee-dashboard");
  return <div className="space-y-6"><SectionCard title="How to read this page" description="This score is based on attendance and tracked working hours for the selected period. It is not a complete HR performance evaluation."><div className="text-sm text-slate-500">Use this as an attendance/work-regularity indicator, not as the only measure of employee quality.</div></SectionCard><PerformanceIndexClient /></div>;
}
