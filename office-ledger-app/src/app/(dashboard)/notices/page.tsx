"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { PageLoadingSkeleton } from "@/components/app/ui";

export default function NoticesRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/announcements");
  }, [router]);

  return <PageLoadingSkeleton />;
}
