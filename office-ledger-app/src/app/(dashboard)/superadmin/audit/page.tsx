"use client";
import SuperadminAccessGate from "@/components/dashboard/SuperadminAccessGate";

export default function SuperadminAuditPage() {
  return <SuperadminAccessGate section="audit" />;
}
