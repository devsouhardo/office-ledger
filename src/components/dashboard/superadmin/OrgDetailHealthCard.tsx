// src/components/dashboard/superadmin/OrgDetailHealthCard.tsx
"use client";

import { HeartPulse } from "lucide-react";
import { SectionCard } from "@/components/app/ui";
import { Badge } from "@/components/ui/badge";
import { formatDate, type OrgRow, statusVariant } from "./org-types";

export default function OrgDetailHealthCard({ org }: { org: OrgRow }) {
  return (
    <SectionCard
      className="min-w-0 overflow-hidden"
      icon={HeartPulse}
      title="System Health"
      description="Platform status and suspension context."
    >
      <div className="space-y-3 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={statusVariant(org.platformStatus)}>{org.platformStatus}</Badge>
          {org.isActive === false ? <Badge variant="outline">Inactive flag</Badge> : null}
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 border-t border-[var(--color-border)] pt-3">
          <dt className="text-xs text-[var(--color-muted-foreground)]">Suspended at</dt>
          <dd className="text-right font-medium text-[var(--color-foreground)]">
            {formatDate(org.suspendedAt)}
          </dd>
          <dt className="text-xs text-[var(--color-muted-foreground)]">Suspension reason</dt>
          <dd className="truncate text-right font-medium text-[var(--color-foreground)]">
            {org.suspensionReason || "None"}
          </dd>
          <dt className="text-xs text-[var(--color-muted-foreground)]">Internal note</dt>
          <dd className="truncate text-right font-medium text-[var(--color-foreground)]">
            {org.internalNote || "None"}
          </dd>
          <dt className="text-xs text-[var(--color-muted-foreground)]">Internal tags</dt>
          <dd className="truncate text-right font-medium text-[var(--color-foreground)]">
            {org.internalTags?.length ? org.internalTags.join(", ") : "None"}
          </dd>
          <dt className="text-xs text-[var(--color-muted-foreground)]">Created</dt>
          <dd className="text-right font-medium text-[var(--color-foreground)]">
            {formatDate(org.createdAt)}
          </dd>
        </dl>
      </div>
    </SectionCard>
  );
}
