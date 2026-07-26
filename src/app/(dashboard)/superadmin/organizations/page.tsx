// src/app/(dashboard)/superadmin/organizations/page.tsx
"use client";

import OrgDirectoryClient from "@/components/dashboard/superadmin/OrgDirectoryClient";
import SuperadminAuthShell from "@/components/dashboard/superadmin/SuperadminAuthShell";

export default function SuperadminOrganizationsPage() {
  return (
    <SuperadminAuthShell>
      <OrgDirectoryClient />
    </SuperadminAuthShell>
  );
}
