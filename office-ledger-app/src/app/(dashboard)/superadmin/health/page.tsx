"use client";
import SuperadminAccessGate from "@/components/dashboard/SuperadminAccessGate";

export default function SuperadminHealthPage() {
  return <SuperadminAccessGate section="health" />;
}
