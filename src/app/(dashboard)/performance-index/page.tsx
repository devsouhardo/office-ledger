"use client";

import { PageContainer, SectionCard } from "@/components/app/ui";
import PerformanceIndexClient from "@/components/dashboard/manager/PerformanceIndexClient";

export default function PerformanceIndexPage() {
  return (
    <PageContainer>
      <SectionCard
        title="How to read this page"
        description="This score is based on attendance and tracked working hours for the selected period. It is not a complete HR performance evaluation."
      >
        <p className="text-sm text-[var(--color-muted-foreground)]">
          Use this as an attendance and work-regularity indicator, not as the only measure of
          employee quality.
        </p>
      </SectionCard>
      <PerformanceIndexClient />
    </PageContainer>
  );
}
