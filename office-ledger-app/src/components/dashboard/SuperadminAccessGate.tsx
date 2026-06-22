"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import type { SuperadminConsoleSection } from "@/components/dashboard/SuperadminManagerConsole";
import { RoleLoadingState } from "@/components/app/ui";

const SuperadminManagerConsole = dynamic(() => import("@/components/dashboard/SuperadminManagerConsole"), {
  loading: () => <RoleLoadingState title="Loading console" description="Preparing platform operations." />,
});

export default function SuperadminAccessGate({ section = "overview" }: { section?: SuperadminConsoleSection }) {
  const pathname = usePathname();
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);

  const checkAccess = async () => {
    setChecking(true);
    try {
      const response = await fetch("/api/superadmin/access", { cache: "no-store" });
      const data = await response.json().catch(() => null);
      const hasAccess = Boolean(response.ok && data?.authenticated);
      setAuthenticated(hasAccess);
      if (!hasAccess) router.replace(`/superadmin/login?next=${encodeURIComponent(pathname)}`);
    } catch {
      setAuthenticated(false);
      router.replace(`/superadmin/login?next=${encodeURIComponent(pathname)}`);
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    void checkAccess();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  if (checking) {
    return <RoleLoadingState title="Checking superadmin access" description="Verifying platform operations access." />;
  }

  if (authenticated) return <SuperadminManagerConsole section={section} />;

  return null;
}
