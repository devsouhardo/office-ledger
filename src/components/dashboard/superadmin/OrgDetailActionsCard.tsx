// src/components/dashboard/superadmin/OrgDetailActionsCard.tsx
"use client";

import { ShieldAlert, Trash2 } from "lucide-react";
import { SectionCard } from "@/components/app/ui";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { OrgRow } from "./org-types";

export default function OrgDetailActionsCard({
  org,
  busy,
  onSuspend,
  onReactivate,
  onPurge,
}: {
  org: OrgRow;
  busy: boolean;
  onSuspend: () => void;
  onReactivate: () => void;
  onPurge: () => void;
}) {
  return (
    <SectionCard
      className="min-w-0 overflow-hidden"
      icon={ShieldAlert}
      title="Quick Actions"
      description="Controlled lifecycle operations for this tenant."
    >
      <div className="flex flex-col gap-3">
        {org.platformStatus === "purging" ? (
          <Badge variant="warning" className="w-fit">
            Purging…
          </Badge>
        ) : org.platformStatus === "deleted" ? (
          <Badge variant="danger" className="w-fit">
            Already deleted
          </Badge>
        ) : org.platformStatus === "suspended" ? (
          <Button size="sm" disabled={busy} onClick={onReactivate}>
            Reactivate organization
          </Button>
        ) : (
          <Button size="sm" variant="outline" disabled={busy} onClick={onSuspend}>
            Suspend organization
          </Button>
        )}

        {org.platformStatus !== "purging" ? (
          <Button
            size="sm"
            variant="outline"
            className="border-[var(--color-danger-border)] text-[var(--color-danger-text)] hover:bg-[var(--color-danger-muted)]"
            disabled={busy}
            onClick={onPurge}
          >
            <Trash2 className="h-4 w-4" />
            Purge organization
          </Button>
        ) : null}

        <p className="text-xs text-[var(--color-muted-foreground)]">
          Purge permanently deletes tenant data after a two-step confirmation. Soft-delete is not
          available as an action.
        </p>
      </div>
    </SectionCard>
  );
}
