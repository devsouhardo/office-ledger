"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { PageLoadingSkeleton } from "@/components/app/ui";

export default function NoticesRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/announcements");
  }, [router]);

  return <PageLoadingSkeleton />;
}
