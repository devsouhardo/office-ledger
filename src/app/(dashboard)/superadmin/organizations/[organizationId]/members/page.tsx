// src/app/(dashboard)/superadmin/organizations/[organizationId]/members/page.tsx
"use client";

import { Suspense, use } from "react";
import { PageContainer } from "@/components/app/ui";
import OrgMembersClient from "@/components/dashboard/superadmin/OrgMembersClient";
import SuperadminAuthShell from "@/components/dashboard/superadmin/SuperadminAuthShell";
import { Skeleton } from "@/components/ui/skeleton";

function MembersFallback() {
  return (
    <PageContainer variant="wide">
      <div className="flex flex-col gap-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-72 w-full rounded-xl" />
      </div>
    </PageContainer>
  );
}

export default function SuperadminOrganizationMembersPage({
  params,
}: {
  params: Promise<{ organizationId: string }>;
}) {
  const { organizationId } = use(params);

  return (
    <SuperadminAuthShell>
      <Suspense fallback={<MembersFallback />}>
        <OrgMembersClient organizationId={organizationId} />
      </Suspense>
    </SuperadminAuthShell>
  );
}
