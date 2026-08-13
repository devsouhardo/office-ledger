// src/components/dashboard/superadmin/OrgDetailOperationsCard.tsx
"use client";

import { ChevronRight, Users } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { EmptyState, SectionCard } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import MembersHoverPreview from "./MembersHoverPreview";
import type { AuditLogRow, OrgRow, SupportNoteRow } from "./org-types";

export default function OrgDetailOperationsCard({
  org,
  notes,
  audit,
  busy,
  onAddSupportNote,
  onSaveOrgNote,
}: {
  org: OrgRow;
  notes: SupportNoteRow[];
  audit: AuditLogRow[];
  busy: boolean;
  onAddSupportNote: (note: string) => Promise<boolean>;
  onSaveOrgNote: (note: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const membersHref = `/superadmin/organizations/${org.id}/members`;

  return (
    <SectionCard
      className="min-w-0 overflow-hidden"
      icon={Users}
      title="Operations & User Management"
      description="Members, offices, support notes, and recent audit activity."
    >
      <div className="space-y-4 text-sm">
        <div className="grid grid-cols-2 gap-2">
          <MembersHoverPreview
            organizationId={org.id}
            memberCount={org.memberCount}
            href={membersHref}
          >
            <Link
              href={membersHref}
              aria-label={`View ${org.memberCount} members`}
              className="group block rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/25 px-3 py-2 transition-all hover:border-[var(--color-primary)]/40 hover:bg-[var(--color-primary-muted)]/35 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)]"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs uppercase tracking-wide text-[var(--color-muted-foreground)]">
                  Members
                </p>
                <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-[var(--color-primary-text)] opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                  View all
                  <ChevronRight className="h-3 w-3" />
                </span>
              </div>
              <p className="text-lg font-semibold text-[var(--color-foreground)]">
                {org.memberCount}
              </p>
            </Link>
          </MembersHoverPreview>
          <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/25 px-3 py-2">
            <p className="text-xs uppercase tracking-wide text-[var(--color-muted-foreground)]">
              Offices
            </p>
            <p className="text-lg font-semibold text-[var(--color-foreground)]">
              {org.locationCount}
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-muted-foreground)]">
            Support notes
          </p>
          <Textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Add a support note for this tenant."
            disabled={busy}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={!draft.trim() || busy}
              onClick={async () => {
                const succeeded = await onAddSupportNote(draft.trim());
                if (succeeded) setDraft("");
              }}
            >
              Add support note
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!draft.trim() || busy}
              onClick={() => onSaveOrgNote(draft.trim())}
            >
              Save as org note
            </Button>
          </div>
          {notes.length === 0 ? (
            <EmptyState
              title="No support notes"
              description="Notes added here stay internal to platform operators."
            />
          ) : (
            <div className="max-h-40 space-y-2 overflow-y-auto">
              {notes.map((note) => (
                <div
                  key={note.id}
                  className="rounded-lg border border-[var(--color-border)] px-3 py-2"
                >
                  <p className="text-[var(--color-foreground)]">{note.note}</p>
                  <p className="mt-1 text-xs text-[var(--color-muted-foreground)]">
                    {new Date(note.created_at).toLocaleString()}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--color-muted-foreground)]">
            Recent audit
          </p>
          {audit.length === 0 ? (
            <p className="text-[var(--color-muted-foreground)]">
              No audit rows for this organization.
            </p>
          ) : (
            <div className="max-h-40 space-y-2 overflow-y-auto">
              {audit.slice(0, 12).map((row) => (
                <div
                  key={row.id}
                  className="rounded-lg border border-[var(--color-border)] px-3 py-2"
                >
                  <p className="font-medium text-[var(--color-foreground)]">{row.action}</p>
                  <p className="text-xs text-[var(--color-muted-foreground)]">
                    {row.target_type ?? "target"} · {row.reason || "No reason"} ·{" "}
                    {new Date(row.created_at).toLocaleString()}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </SectionCard>
  );
}
