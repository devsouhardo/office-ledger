// src/components/dashboard/superadmin/SuperadminAuthShell.tsx
"use client";

import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { RoleLoadingState } from "@/components/app/ui";

export default function SuperadminAuthShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [checking, setChecking] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const checkAccess = async () => {
      setChecking(true);
      try {
        const response = await fetch("/api/superadmin/access", { cache: "no-store" });
        const data = await response.json().catch(() => null);
        const hasAccess = Boolean(response.ok && data?.authenticated);
        if (cancelled) return;
        setAuthenticated(hasAccess);
        if (!hasAccess) router.replace(`/superadmin/login?next=${encodeURIComponent(pathname)}`);
      } catch {
        if (cancelled) return;
        setAuthenticated(false);
        router.replace(`/superadmin/login?next=${encodeURIComponent(pathname)}`);
      } finally {
        if (!cancelled) setChecking(false);
      }
    };
    void checkAccess();
    return () => {
      cancelled = true;
    };
  }, [pathname, router]);

  if (checking) {
    return (
      <RoleLoadingState
        title="Checking superadmin access"
        description="Verifying platform operations access."
      />
    );
  }

  if (!authenticated) return null;
  return <>{children}</>;
}
