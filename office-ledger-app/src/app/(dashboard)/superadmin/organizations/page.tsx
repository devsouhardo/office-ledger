// src/app/(dashboard)/superadmin/organizations/page.tsx
"use client";

import SuperadminAuthShell from "@/components/dashboard/superadmin/SuperadminAuthShell";
import OrgDirectoryClient from "@/components/dashboard/superadmin/OrgDirectoryClient";

export default function SuperadminOrganizationsPage() {
  return (
    <SuperadminAuthShell>
      <OrgDirectoryClient />
    </SuperadminAuthShell>
  );
}
