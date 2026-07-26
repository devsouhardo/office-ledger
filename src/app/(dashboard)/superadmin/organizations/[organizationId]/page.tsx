// src/app/(dashboard)/superadmin/organizations/[organizationId]/page.tsx
"use client";

import { use } from "react";
import OrgDetailClient from "@/components/dashboard/superadmin/OrgDetailClient";
import SuperadminAuthShell from "@/components/dashboard/superadmin/SuperadminAuthShell";

export default function SuperadminOrganizationDetailPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = use(params);

  return (
    <SuperadminAuthShell>
      <OrgDetailClient organizationId={organizationId} />
    </SuperadminAuthShell>
  );
}
