"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { PageLoadingSkeleton } from "@/components/app/ui";

export default function ScheduleRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/calendar");
  }, [router]);

  return <PageLoadingSkeleton />;
}
