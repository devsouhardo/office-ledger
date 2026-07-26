import EmployeeProfileClient from "@/components/dashboard/manager/EmployeeProfileClient";

export default async function PersonProfilePage({
  params,
}: {
  params: Promise<{ membershipId: string }>;
}) {
  const { membershipId } = await params;
  return <EmployeeProfileClient userId={membershipId} />;
}
