// src/components/dashboard/superadmin/OrgDetailHeader.tsx
"use client";

import { ArrowLeft, RefreshCw } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/app/ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { type OrgRow, statusVariant } from "./org-types";

export default function OrgDetailHeader({
  org,
  loading,
  onRefresh,
}: {
  org: OrgRow;
  loading?: boolean;
  onRefresh: () => void;
}) {
  return (
    <PageHeader
      eyebrow="Organization detail"
      title={org.name}
      description={`${org.billingEmail} · Owner ${org.owner?.email ?? "none"}`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={statusVariant(org.platformStatus)}>{org.platformStatus}</Badge>
          <Badge variant={statusVariant(org.subscription.effectiveStatus)}>
            {org.subscription.effectiveStatus}
          </Badge>
          <Button asChild variant="outline" size="sm">
            <Link href="/superadmin/organizations">
              <ArrowLeft className="h-4 w-4" />
              Back
            </Link>
          </Button>
          <Button variant="outline" size="sm" onClick={onRefresh} disabled={loading}>
            <RefreshCw className="h-4 w-4" />
            Refresh
          </Button>
        </div>
      }
    />
  );
}
