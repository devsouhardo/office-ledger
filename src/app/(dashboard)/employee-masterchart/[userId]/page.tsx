"use client";
import { use } from "react";
import EmployeeProfileClient from "@/components/dashboard/manager/EmployeeProfileClient";
export default function EmployeeProfilePage({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = use(params);
  return <EmployeeProfileClient userId={userId} />;
}
