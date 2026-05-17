"use client"
import { SectionCard } from "@/components/app/ui"
import PerformanceIndexClient from "@/components/dashboard/manager/PerformanceIndexClient"
export default function PerformanceIndexPage() { return <div className="space-y-6"><SectionCard title="How to read this page" description="This score is based on attendance and tracked working hours for the selected period. It is not a complete HR performance evaluation."><div className="text-sm text-slate-500">Use this as an attendance/work-regularity indicator, not as the only measure of employee quality.</div></SectionCard><PerformanceIndexClient /></div> }
