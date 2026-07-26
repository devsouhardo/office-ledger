// src/components/dashboard/superadmin/OrgDirectoryCard.tsx
"use client";

import { Building2, MapPin, Users } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { type OrgRow, statusVariant } from "./org-types";

export default function OrgDirectoryCard({ org }: { org: OrgRow }) {
  const initial = (org.name.trim().charAt(0) || "?").toUpperCase();
  const planName = org.subscription.plan?.name ?? "No plan";

  return (
    <article className="group flex min-w-0 flex-col overflow-hidden rounded-xl border border-[var(--color-border)] bg-[var(--color-card)] p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--color-office-purple)] hover:shadow-[0_6px_20px_rgb(10_31_61_/_0.08)]">
      <div className="flex items-start gap-3">
        <div
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--color-office-navy)] text-lg font-semibold text-white transition-transform duration-200 group-hover:scale-105"
          aria-hidden
        >
          {initial}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-base font-semibold text-[var(--color-foreground)]">
              {org.name}
            </h2>
            <Badge variant={statusVariant(org.platformStatus)}>{org.platformStatus}</Badge>
          </div>
          <p className="mt-1 truncate text-sm text-[var(--color-muted-foreground)]">
            {org.owner?.name ?? "No owner"} · {org.owner?.email ?? org.billingEmail}
          </p>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/25 px-2 py-2">
          <Users className="mx-auto h-3.5 w-3.5 text-[var(--color-muted-foreground)]" />
          <p className="mt-1 text-sm font-semibold text-[var(--color-foreground)]">
            {org.memberCount}
          </p>
          <p className="text-[10px] uppercase tracking-wide text-[var(--color-muted-foreground)]">
            Members
          </p>
        </div>
        <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/25 px-2 py-2">
          <MapPin className="mx-auto h-3.5 w-3.5 text-[var(--color-muted-foreground)]" />
          <p className="mt-1 text-sm font-semibold text-[var(--color-foreground)]">
            {org.locationCount}
          </p>
          <p className="text-[10px] uppercase tracking-wide text-[var(--color-muted-foreground)]">
            Offices
          </p>
        </div>
        <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/25 px-2 py-2">
          <Building2 className="mx-auto h-3.5 w-3.5 text-[var(--color-muted-foreground)]" />
          <p className="mt-1 truncate text-sm font-semibold text-[var(--color-foreground)]">
            {planName}
          </p>
          <p className="text-[10px] uppercase tracking-wide text-[var(--color-muted-foreground)]">
            Plan
          </p>
        </div>
      </div>

      <div className="mt-4">
        <Button asChild className="w-full" size="sm">
          <Link href={`/superadmin/organizations/${org.id}`}>View Details</Link>
        </Button>
      </div>
    </article>
  );
}
