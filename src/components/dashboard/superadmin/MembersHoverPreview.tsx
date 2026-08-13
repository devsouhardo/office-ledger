// src/components/dashboard/superadmin/MembersHoverPreview.tsx
"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { Skeleton } from "@/components/ui/skeleton";
import { type OrgMemberRow, type OrgMembersResponse, statusVariant } from "./org-types";

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

function MemberPreviewRow({ member }: { member: OrgMemberRow }) {
  return (
    <div className="flex items-center gap-2.5 px-3 py-2">
      <Avatar className="h-7 w-7">
        <AvatarFallback className="text-[10px]">{initials(member.name)}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-[var(--color-foreground)]">{member.name}</p>
        <p className="truncate text-xs text-[var(--color-muted-foreground)]">
          {member.email || member.role}
        </p>
      </div>
      <Badge variant={statusVariant(member.status)} className="shrink-0 capitalize">
        {member.status}
      </Badge>
    </div>
  );
}

export default function MembersHoverPreview({
  organizationId,
  memberCount,
  href,
  children,
}: {
  organizationId: string;
  memberCount: number;
  href: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorText, setErrorText] = useState("");
  const [preview, setPreview] = useState<OrgMembersResponse | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const fetchedRef = useRef(false);

  useEffect(() => {
    fetchedRef.current = false;
    setPreview(null);
    setErrorText("");
    setLoading(false);
    abortRef.current?.abort();
  }, [organizationId]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!open || fetchedRef.current) return;

    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;
    setLoading(true);
    setErrorText("");

    void (async () => {
      try {
        const response = await fetch(
          `/api/superadmin/organizations/${organizationId}/members?page=1&pageSize=5`,
          { cache: "no-store", signal: controller.signal },
        );
        const data = await response.json().catch(() => null);
        if (controller.signal.aborted) return;
        if (!response.ok) {
          throw new Error(data?.error || "Failed to load members.");
        }
        setPreview(data as OrgMembersResponse);
        fetchedRef.current = true;
      } catch (error) {
        if (controller.signal.aborted) return;
        setErrorText(error instanceof Error ? error.message : "Failed to load members.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
  }, [open, organizationId]);

  const members = preview?.members ?? [];
  const total = preview?.summary.totalMembers ?? memberCount;

  return (
    <HoverCard open={open} onOpenChange={setOpen} openDelay={250} closeDelay={120}>
      <HoverCardTrigger asChild>{children}</HoverCardTrigger>
      <HoverCardContent side="bottom" align="start" className="overflow-hidden p-0">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--color-border)] px-3 py-2.5">
          <div>
            <p className="text-sm font-semibold text-[var(--color-foreground)]">Members</p>
            <p className="text-xs text-[var(--color-muted-foreground)]">
              {total} total{preview ? ` · showing ${members.length}` : ""}
            </p>
          </div>
          {preview?.summary ? (
            <div className="flex flex-wrap justify-end gap-1">
              {(["active", "pending", "deactivated"] as const).map((key) => {
                const count = preview.summary.byStatus[key] ?? 0;
                if (!count) return null;
                return (
                  <Badge key={key} variant={statusVariant(key)} className="capitalize">
                    {count} {key}
                  </Badge>
                );
              })}
            </div>
          ) : null}
        </div>

        <div className="max-h-64 overflow-y-auto py-1">
          {loading && !preview ? (
            <div className="flex flex-col gap-2 px-3 py-2">
              {Array.from({ length: 3 }).map((_, index) => (
                <div key={index} className="flex items-center gap-2.5">
                  <Skeleton className="h-7 w-7 rounded-full" />
                  <div className="flex-1 space-y-1.5">
                    <Skeleton className="h-3 w-28" />
                    <Skeleton className="h-2.5 w-36" />
                  </div>
                </div>
              ))}
            </div>
          ) : errorText ? (
            <p className="px-3 py-3 text-xs text-[var(--color-danger-text)]">{errorText}</p>
          ) : members.length === 0 ? (
            <p className="px-3 py-3 text-xs text-[var(--color-muted-foreground)]">
              No members yet.
            </p>
          ) : (
            members.map((member) => <MemberPreviewRow key={member.id} member={member} />)
          )}
        </div>

        <div className="border-t border-[var(--color-border)] px-3 py-2">
          <Link
            href={href}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--color-primary-text)] transition-colors hover:underline"
          >
            View all {total}
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </HoverCardContent>
    </HoverCard>
  );
}
