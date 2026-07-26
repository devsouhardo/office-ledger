// src/components/dashboard/SuperadminAccessGate.tsx
"use client";

import dynamic from "next/dynamic";
import { RoleLoadingState } from "@/components/app/ui";
import type { SuperadminConsoleSection } from "@/components/dashboard/SuperadminManagerConsole";
import SuperadminAuthShell from "@/components/dashboard/superadmin/SuperadminAuthShell";

const SuperadminManagerConsole = dynamic(
  () => import("@/components/dashboard/SuperadminManagerConsole"),
  {
    loading: () => (
      <RoleLoadingState title="Loading console" description="Preparing platform operations." />
    ),
  },
);

export default function SuperadminAccessGate({
  section = "overview",
}: {
  section?: SuperadminConsoleSection;
}) {
  return (
    <SuperadminAuthShell>
      <SuperadminManagerConsole section={section} />
    </SuperadminAuthShell>
  );
}
