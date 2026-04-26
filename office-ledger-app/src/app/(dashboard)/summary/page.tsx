"use client";

import { useState } from "react";
import {
  Clipboard,
  Clock3,
  MessageSquareShare,
  NotebookText,
  Users,
} from "lucide-react";
import { PageHeader } from "@/components/app/ui";
import { useWorkspaceStore } from "@/lib/workspace-store";

export default function SummaryPage() {
  const { snapshot } = useWorkspaceStore();
  const [copied, setCopied] = useState(false);

  const today = new Date().toISOString().split("T")[0];

  const attendance = snapshot.attendance.filter((item) => item.date === today);
  const presentToday = attendance.filter((item) => item.status === "present").length;
  const lateToday = attendance.filter((item) => item.status === "late").length;
  const remoteToday = attendance.filter((item) => item.status === "remote").length;
  const leaveToday = attendance.filter((item) => item.status === "on_leave").length;
  const absentToday = attendance.filter((item) => item.status === "absent").length;

  const pendingTasks = snapshot.tasks.filter((item) => item.status !== "done");
  const urgentTasks = pendingTasks.filter((item) => item.priority === "urgent");
  const blockedTasks = pendingTasks.filter((item) => item.status === "blocked");

  const complaintsOpen = snapshot.complaints.filter((item) => item.status !== "resolved");
  const urgentNotices = snapshot.notices.filter((item) => item.type === "urgent").slice(0, 2);
  const meetingsToday = snapshot.meetings
    .filter((item) => item.date === today)
    .sort((left, right) => left.startTime.localeCompare(right.startTime));
  const nextMeeting = meetingsToday[0] ?? null;

  const reportText = `*EOD Report - ${new Date().toLocaleDateString("en-GB")}*
**Attendance**: ${presentToday} Present, ${lateToday} Late, ${remoteToday} Remote, ${absentToday} Absent
**Tasks**: ${pendingTasks.length} Pending, ${urgentTasks.length} Urgent, ${blockedTasks.length} Blocked
**Schedule**: ${meetingsToday.length} Meetings today
**Issues**: ${complaintsOpen.length} Open`;

  const copy = async () => {
    await navigator.clipboard.writeText(reportText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <PageHeader
        eyebrow="Daily summary"
        title="Operations pulse"
        description="A compact summary of attendance, work pressure, issues, and schedule activity for today."
        actions={
          <button onClick={copy} className={copied ? "cta-secondary" : "cta-primary"}>
            <Clipboard className="h-4 w-4" />
            {copied ? "Copied" : "Copy report"}
          </button>
        }
      />

      <section className="surface-card overflow-hidden p-5 sm:p-6">
        <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h2 className="font-display text-xl tracking-[-0.04em] text-slate-900">Shareable report</h2>
            <p className="text-sm text-slate-500">A clearer brief for WhatsApp, Slack, email, or your end-of-day manager update.</p>
          </div>
          <button onClick={copy} className={copied ? "cta-secondary" : "cta-primary"}>
            <Clipboard className="h-4 w-4" />
            {copied ? "Copied" : "Copy report"}
          </button>
        </div>

        <div className="grid gap-4 xl:grid-cols-[0.95fr_1.05fr]">
          <div className="rounded-[28px] border border-slate-200/80 bg-[linear-gradient(180deg,rgba(248,250,252,0.96)_0%,rgba(255,255,255,0.92)_100%)] p-4 sm:p-5">
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-600">
              <MessageSquareShare className="h-3.5 w-3.5" />
              Report highlights
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-[22px] border border-slate-200 bg-white px-4 py-4">
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-slate-500">Attendance</p>
                <p className="mt-2 text-2xl font-semibold tracking-[-0.04em] text-slate-900">{presentToday + lateToday + remoteToday}</p>
                <p className="mt-1 text-sm text-slate-500">checked in, with {absentToday} absent</p>
              </div>
              <div className="rounded-[22px] border border-slate-200 bg-white px-4 py-4">
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-slate-500">Tasks</p>
                <p className="mt-2 text-2xl font-semibold tracking-[-0.04em] text-slate-900">{pendingTasks.length}</p>
                <p className="mt-1 text-sm text-slate-500">{urgentTasks.length} urgent, {blockedTasks.length} blocked</p>
              </div>
              <div className="rounded-[22px] border border-slate-200 bg-white px-4 py-4">
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-slate-500">Meetings</p>
                <p className="mt-2 text-2xl font-semibold tracking-[-0.04em] text-slate-900">{meetingsToday.length}</p>
                <p className="mt-1 text-sm text-slate-500">
                  {nextMeeting ? `next at ${nextMeeting.startTime}` : "no meetings today"}
                </p>
              </div>
              <div className="rounded-[22px] border border-slate-200 bg-white px-4 py-4">
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-slate-500">Issues</p>
                <p className="mt-2 text-2xl font-semibold tracking-[-0.04em] text-slate-900">{complaintsOpen.length}</p>
                <p className="mt-1 text-sm text-slate-500">{urgentNotices.length} urgent notices active</p>
              </div>
            </div>

            <div className="mt-4 space-y-3">
              <div className="rounded-[24px] border border-emerald-200/80 bg-emerald-50/80 px-4 py-4">
                <div className="flex items-start gap-3">
                  <Users className="mt-0.5 h-4 w-4 text-emerald-700" />
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Attendance line</p>
                    <p className="mt-1 text-sm leading-6 text-slate-600">
                      {presentToday} present, {lateToday} late, {remoteToday} remote, {leaveToday} on leave.
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-[24px] border border-cyan-200/80 bg-cyan-50/80 px-4 py-4">
                <div className="flex items-start gap-3">
                  <Clock3 className="mt-0.5 h-4 w-4 text-cyan-700" />
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Manager cue</p>
                    <p className="mt-1 text-sm leading-6 text-slate-600">
                      {nextMeeting
                        ? `The next meeting is ${nextMeeting.title} at ${nextMeeting.startTime}.`
                        : "No meeting handoff is needed today from the schedule board."}
                    </p>
                  </div>
                </div>
              </div>

              <div className="rounded-[24px] border border-slate-200 bg-slate-50/90 px-4 py-4">
                <div className="flex items-start gap-3">
                  <NotebookText className="mt-0.5 h-4 w-4 text-slate-600" />
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Suggested tone</p>
                    <p className="mt-1 text-sm leading-6 text-slate-600">
                      Keep the update short: attendance status first, then workload pressure, then meeting and issue notes.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-[28px] bg-[linear-gradient(135deg,rgba(17,17,34,0.96)_0%,rgba(50,52,103,0.95)_44%,rgba(10,88,92,0.9)_100%)] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-300/80">Preview</p>
                <p className="mt-1 text-sm text-slate-300">Ready-to-share message body</p>
              </div>
              <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-200">
                EOD brief
              </span>
            </div>

            <div className="rounded-[24px] border border-white/10 bg-white/[0.03] p-4 font-mono text-sm leading-7 whitespace-pre-wrap text-emerald-300">
              {reportText}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <span className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-[11px] font-semibold text-slate-300">
                {presentToday + lateToday + remoteToday} checked in
              </span>
              <span className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-[11px] font-semibold text-slate-300">
                {pendingTasks.length} pending tasks
              </span>
              <span className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-[11px] font-semibold text-slate-300">
                {meetingsToday.length} scheduled meetings
              </span>
              <span className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-[11px] font-semibold text-slate-300">
                {urgentNotices.length} urgent notices
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
