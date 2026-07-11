// src/app/(dashboard)/superadmin/organizations/[organizationId]/page.tsx
"use client";

import { use } from "react";
import SuperadminAuthShell from "@/components/dashboard/superadmin/SuperadminAuthShell";
import OrgDetailClient from "@/components/dashboard/superadmin/OrgDetailClient";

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
