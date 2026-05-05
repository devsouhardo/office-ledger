"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import {
  ArrowUpRight,
  CalendarClock,
  Clock3,
  Plus,
  Sparkles,
} from "lucide-react";
import { PageHeader } from "@/components/app/ui";
import { useWorkspaceStore, type MeetingRecord, type ScheduledBreak } from "@/lib/workspace-store";

function toMinutes(value: string) {
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}

function formatClockLabel(value: string) {
  const [hour, minute] = value.split(":").map(Number);
  const suffix = hour >= 12 ? "PM" : "AM";
  const normalizedHour = hour % 12 || 12;
  return `${normalizedHour}:${String(minute).padStart(2, "0")} ${suffix}`;
}

function formatDateLabel(value: string) {
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

function getRelativeDateLabel(value: string, today: string) {
  if (value === today) {
    return "Today";
  }

  const start = new Date(`${today}T00:00:00`);
  const target = new Date(`${value}T00:00:00`);
  const diff = Math.round((target.getTime() - start.getTime()) / 86400000);

  if (diff === 1) {
    return "Tomorrow";
  }

  if (diff > 1 && diff < 7) {
    return `In ${diff} days`;
  }

  return formatDateLabel(value);
}

function getPrayerOverlap(startTime: string, endTime: string, prayerBreaks: ScheduledBreak[]) {
  if (!startTime || !endTime) return null;
  const start = toMinutes(startTime);
  const end = toMinutes(endTime);
  return prayerBreaks.find((entry) => start < toMinutes(entry.end) && end > toMinutes(entry.start)) ?? null;
}

function getBreakOverlap(startTime: string, endTime: string, breaks: ScheduledBreak[]) {
  if (!startTime || !endTime) return null;
  const start = toMinutes(startTime);
  const end = toMinutes(endTime);
  return breaks.find((entry) => start < toMinutes(entry.end) && end > toMinutes(entry.start)) ?? null;
}

function hasMeetingConflict(meeting: MeetingRecord, meetings: MeetingRecord[]) {
  return meetings.some(
    (candidate) =>
      candidate.id !== meeting.id &&
      candidate.date === meeting.date &&
      toMinutes(meeting.startTime) < toMinutes(candidate.endTime) &&
      toMinutes(meeting.endTime) > toMinutes(candidate.startTime),
  );
}

export default function SchedulePage() {
  const { data: session } = useSession();
  const { snapshot, setSnapshot } = useWorkspaceStore();
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingMeetingId, setEditingMeetingId] = useState<string | null>(null);
  const [deletingMeetingId, setDeletingMeetingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: "",
    date: new Date().toISOString().split("T")[0],
    startTime: "",
    endTime: "",
    description: "",
    meetingLink: "",
  });
  const [error, setError] = useState("");
  const isManager = ["manager", "superadmin"].includes(session?.user?.role ?? "");

  const prayerBreaks = useMemo(
    () => snapshot.settings.scheduledBreaks.filter((entry) => entry.category === "prayer"),
    [snapshot.settings.scheduledBreaks],
  );
  const otherBreaks = useMemo(
    () => snapshot.settings.scheduledBreaks.filter((entry) => entry.category !== "prayer"),
    [snapshot.settings.scheduledBreaks],
  );
  const today = new Date().toISOString().split("T")[0];

  const meetings = useMemo(
    () =>
      [...snapshot.meetings].sort((left, right) =>
        `${left.date}T${left.startTime}`.localeCompare(`${right.date}T${right.startTime}`),
      ),
    [snapshot.meetings],
  );

  const meetingsToday = meetings.filter((meeting) => meeting.date === today);
  const upcomingMeetings = meetings.filter((meeting) => meeting.date > today);
  const conflict = getPrayerOverlap(form.startTime, form.endTime, prayerBreaks);

  useEffect(() => {
    let cancelled = false;

    const loadMeetings = async () => {
      try {
        const response = await fetch("/api/meetings", { cache: "no-store" });
        if (!response.ok) {
          return;
        }

        const data = await response.json();
        if (cancelled || !Array.isArray(data.meetings)) {
          return;
        }

        setSnapshot((current) => ({
          ...current,
          meetings: data.meetings as MeetingRecord[],
        }));
      } catch {
        return;
      }
    };

    void loadMeetings();

    return () => {
      cancelled = true;
    };
  }, [setSnapshot]);

  const resetComposer = () => {
    setForm({
      title: "",
      date: today,
      startTime: "",
      endTime: "",
      description: "",
      meetingLink: "",
    });
    setEditingMeetingId(null);
    setShowForm(false);
    setError("");
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");

    if (!form.title.trim() || !form.date || !form.startTime || !form.endTime) {
      setError("Title, date, start time, and end time are required.");
      return;
    }

    if (toMinutes(form.endTime) <= toMinutes(form.startTime)) {
      setError("End time must be later than start time.");
      return;
    }

    const overlapWithMeeting = meetings.some(
      (meeting) =>
        meeting.id !== editingMeetingId &&
        meeting.date === form.date &&
        toMinutes(form.startTime) < toMinutes(meeting.endTime) &&
        toMinutes(form.endTime) > toMinutes(meeting.startTime),
    );

    try {
      setSaving(true);

      const response = await fetch(editingMeetingId ? `/api/meetings/${editingMeetingId}` : "/api/meetings", {
        method: editingMeetingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title,
          date: form.date,
          startTime: form.startTime,
          endTime: form.endTime,
          description: form.description,
          meetingLink: form.meetingLink,
          conflictWithPrayer: Boolean(conflict),
          conflictWithMeeting: overlapWithMeeting,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setError(data.error || `Failed to ${editingMeetingId ? "update" : "create"} meeting.`);
        return;
      }

      setSnapshot((current) => ({
        ...current,
        meetings: editingMeetingId
          ? current.meetings.map((meeting) =>
              meeting.id === editingMeetingId ? (data.meeting as MeetingRecord) : meeting,
            )
          : [data.meeting as MeetingRecord, ...current.meetings],
      }));

      resetComposer();
    } catch {
      setError(`Failed to ${editingMeetingId ? "update" : "create"} meeting.`);
    } finally {
      setSaving(false);
    }
  };

  const startEditingMeeting = (meeting: MeetingRecord) => {
    setEditingMeetingId(meeting.id);
    setForm({
      title: meeting.title,
      date: meeting.date,
      startTime: meeting.startTime,
      endTime: meeting.endTime,
      description: meeting.description,
      meetingLink: meeting.meetingLink ?? "",
    });
    setShowForm(true);
    setError("");
  };

  const handleDeleteMeeting = async (meetingId: string) => {
    if (!isManager) {
      return;
    }

    setDeletingMeetingId(meetingId);
    setError("");

    try {
      const response = await fetch(`/api/meetings/${meetingId}`, { method: "DELETE" });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        setError(data?.error || "Failed to delete meeting.");
        return;
      }

      setSnapshot((current) => ({
        ...current,
        meetings: current.meetings.filter((meeting) => meeting.id !== meetingId),
      }));

      if (editingMeetingId === meetingId) {
        resetComposer();
      }
    } catch {
      setError("Failed to delete meeting.");
    } finally {
      setDeletingMeetingId(null);
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Schedule"
        title="Daily planning board"
        description="Plan meetings, review prayer windows, track today’s timeline, and keep upcoming sessions visible from one board."
        actions={
          isManager ? (
            <button
              className="cta-primary flex items-center gap-2"
              onClick={() => {
                if (showForm) {
                  resetComposer();
                  return;
                }

                setShowForm(true);
                setEditingMeetingId(null);
                setError("");
              }}
              type="button"
            >
              <Plus className="h-4 w-4" />
              {showForm ? "Close planner" : "New meeting"}
            </button>
          ) : null
        }
      />

      {showForm ? (
        <section className="surface-card rounded-[30px] border border-slate-200/80 p-5 shadow-[0_24px_70px_-40px_rgba(15,23,42,0.35)] sm:p-6">
          <div className="mb-5 space-y-1">
            <h3 className="font-display text-2xl tracking-[-0.04em] text-slate-950">
              {editingMeetingId ? "Edit meeting block" : "Create a meeting block"}
            </h3>
            <p className="text-sm text-slate-600">
              Build the slot here, then use the live board to review prayer windows, timeline coverage, and upcoming sessions.
            </p>
          </div>
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="input-shell">
                <label className="input-label">Meeting title</label>
                <input
                  className="input-control"
                  value={form.title}
                  onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
                  placeholder="Leadership sync"
                />
              </div>
              <div className="input-shell">
                <label className="input-label">Meeting date</label>
                <input
                  className="input-control"
                  type="date"
                  value={form.date}
                  onChange={(event) => setForm((current) => ({ ...current, date: event.target.value }))}
                />
              </div>
              <div className="input-shell">
                <label className="input-label">Start time</label>
                <input
                  className="input-control"
                  type="time"
                  value={form.startTime}
                  onChange={(event) => setForm((current) => ({ ...current, startTime: event.target.value }))}
                />
              </div>
              <div className="input-shell">
                <label className="input-label">End time</label>
                <input
                  className="input-control"
                  type="time"
                  value={form.endTime}
                  onChange={(event) => setForm((current) => ({ ...current, endTime: event.target.value }))}
                />
              </div>
              <div className="input-shell md:col-span-2">
                <label className="input-label">Description</label>
                <textarea
                  className="input-control min-h-28 resize-y"
                  value={form.description}
                  onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
                  placeholder="Agenda, context, or preparation notes."
                />
              </div>
              <div className="input-shell md:col-span-2">
                <label className="input-label">Meeting link</label>
                <input
                  className="input-control"
                  type="url"
                  value={form.meetingLink}
                  onChange={(event) => setForm((current) => ({ ...current, meetingLink: event.target.value }))}
                  placeholder="https://meet.google.com/..."
                />
              </div>
            </div>

            <div className="grid gap-3 lg:grid-cols-2">
              <div
                className={`rounded-2xl border px-4 py-3 text-sm ${
                  conflict
                    ? "border-amber-200 bg-amber-50 text-amber-900"
                    : "border-emerald-200 bg-emerald-50 text-emerald-900"
                }`}
              >
                <p className="font-semibold">
                  {conflict
                    ? `Prayer overlap detected with ${conflict.name}.`
                    : "No prayer-window conflict detected."}
                </p>
                <p className="mt-1 text-xs opacity-80">
                  {conflict ? `${conflict.start} - ${conflict.end}` : "This slot is clear against the configured prayer blocks."}
                </p>
              </div>

              <div
                className={`rounded-2xl border px-4 py-3 text-sm ${
                  error ? "border-rose-200 bg-rose-50 text-rose-900" : "border-slate-200 bg-slate-50 text-slate-700"
                }`}
              >
                <p className="font-semibold">{error ? "Planner issue" : "Scheduling signal"}</p>
                <p className="mt-1 text-xs opacity-80">
                  {error || "Checking for meeting overlap on the same day before final save."}
                </p>
              </div>
            </div>

            <div className="flex justify-end">
              <div className="flex gap-3">
                {editingMeetingId ? (
                  <button type="button" className="cta-secondary" onClick={resetComposer}>
                    Cancel edit
                  </button>
                ) : null}
                <button className="cta-primary min-w-[180px]" type="submit" disabled={saving}>
                  {saving ? "Saving..." : editingMeetingId ? "Update meeting" : "Save meeting"}
                </button>
              </div>
            </div>
          </form>
        </section>
      ) : null}

      <div className="relative overflow-hidden rounded-[34px] border border-slate-200 bg-[linear-gradient(135deg,rgba(8,51,68,0.98)_0%,rgba(8,145,178,0.92)_58%,rgba(16,185,129,0.88)_100%)] p-4 text-white shadow-[0_32px_90px_-36px_rgba(8,51,68,0.78)] sm:p-5">
        <div className="absolute inset-y-0 right-0 w-1/2 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.22),transparent_52%)]" />
        <div className="relative space-y-4">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
            <div className="max-w-2xl space-y-2">
              <span className="inline-flex w-fit items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.24em] text-cyan-50">
                <Sparkles className="h-3.5 w-3.5" />
                Live schedule
              </span>
              <div className="space-y-2">
                <h2 className="font-display text-3xl tracking-[-0.05em] sm:text-4xl">
                  {meetingsToday.length === 0 ? "No meetings scheduled today." : `${meetingsToday.length} meetings on today's board.`}
                </h2>
                <p className="max-w-xl text-sm leading-6 text-cyan-50/80 sm:text-base">
                  One dashboard for prayer windows, today’s flow, and upcoming meetings.
                </p>
              </div>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <div className="rounded-[24px] border border-white/20 bg-white/10 px-3.5 py-3.5 backdrop-blur-md">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-cyan-100/70">Today</p>
                    <p className="mt-2 font-display text-4xl tracking-[-0.05em]">{meetingsToday.length}</p>
                  </div>
                  <CalendarClock className="h-5 w-5 text-cyan-50/80" />
                </div>
              </div>
              <div className="rounded-[24px] border border-white/20 bg-white/10 px-3.5 py-3.5 backdrop-blur-md">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-cyan-100/70">Focus Date</p>
                  <p className="mt-2 text-lg font-semibold text-white">{formatDateLabel(today)}</p>
                </div>
              </div>
            </div>
          </div>

          <div className="grid gap-3.5 xl:grid-cols-[0.8fr_0.9fr_1.15fr]">
            <section className="rounded-[24px] border border-white/20 bg-white/10 p-4 backdrop-blur-md">
              <div className="mb-5 space-y-1">
                <h3 className="font-display text-xl tracking-[-0.04em] text-white">Prayer & break windows</h3>
                <p className="text-sm text-cyan-50/70">Configured windows used to flag prayer and break overlaps.</p>
              </div>
              <div className="space-y-5">
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-cyan-50/60">Prayer reference</p>
                  {prayerBreaks.length === 0 ? (
                    <div className="rounded-[20px] border border-dashed border-white/20 bg-white/5 px-4 py-6 text-center">
                      <p className="font-semibold text-white">No prayer windows yet</p>
                      <p className="mt-1 text-sm text-cyan-50/70">Managers can add them from Settings.</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {prayerBreaks.map((entry) => (
                        <div
                          key={entry.id}
                          className="rounded-[20px] border border-white/10 bg-white/10 px-3.5 py-3"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div>
                              <p className="text-sm font-semibold text-white">{entry.name}</p>
                              <p className="text-xs text-cyan-50/65">Prayer block</p>
                            </div>
                            <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-cyan-50">
                              {entry.start} - {entry.end}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-[0.22em] text-cyan-50/60">Other breaks</p>
                  {otherBreaks.length === 0 ? (
                    <div className="rounded-[20px] border border-dashed border-white/20 bg-white/5 px-4 py-6 text-center">
                      <p className="font-semibold text-white">No other breaks yet</p>
                      <p className="mt-1 text-sm text-cyan-50/70">Lunch and focus windows will appear here.</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {otherBreaks.map((entry) => (
                        <div
                          key={entry.id}
                          className="rounded-[20px] border border-white/10 bg-white/10 px-3.5 py-3"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div>
                              <p className="text-sm font-semibold text-white">{entry.name}</p>
                              <p className="text-xs uppercase tracking-[0.18em] text-cyan-50/60">{entry.category}</p>
                            </div>
                            <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-cyan-50">
                              {entry.start} - {entry.end}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>

            <section className="rounded-[24px] border border-white/20 bg-white/10 p-4 backdrop-blur-md">
              <div className="mb-5 space-y-1">
                <h3 className="font-display text-xl tracking-[-0.04em] text-white">Coming up</h3>
                <p className="text-sm text-cyan-50/70">The next scheduled meetings in the workspace.</p>
              </div>
              {upcomingMeetings.length === 0 ? (
                <div className="rounded-[24px] border border-dashed border-white/20 bg-white/5 px-5 py-10 text-center">
                  <p className="font-semibold text-white">Nothing queued after today</p>
                  <p className="mt-1 text-sm text-cyan-50/70">Future meetings will appear here.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {upcomingMeetings.slice(0, 8).map((meeting) => {
                    const prayerConflict = getPrayerOverlap(meeting.startTime, meeting.endTime, prayerBreaks);
                    const breakConflict = getBreakOverlap(meeting.startTime, meeting.endTime, otherBreaks);
                    const meetingConflict = hasMeetingConflict(meeting, meetings);

                    return (
                        <div
                        key={meeting.id}
                        className="rounded-[20px] border border-white/10 bg-white/10 px-3.5 py-3.5 transition-transform hover:-translate-y-0.5"
                        >
                        <div className="flex items-start justify-between gap-4">
                          <div className="min-w-0 space-y-2">
                          <p className="text-sm font-semibold text-white">{meeting.title}</p>
                          <p className="text-xs font-medium uppercase tracking-[0.18em] text-cyan-50/60">
                            {getRelativeDateLabel(meeting.date, today)}
                          </p>
                          <p className="text-sm text-cyan-50/70">
                            {formatClockLabel(meeting.startTime)} - {formatClockLabel(meeting.endTime)}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {prayerConflict ? (
                            <span className="rounded-full bg-amber-100/20 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-amber-50">
                              Prayer overlap
                            </span>
                            ) : null}
                            {breakConflict ? (
                            <span className="rounded-full bg-cyan-100/18 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-50">
                              Break window
                            </span>
                            ) : null}
                            {meetingConflict ? (
                            <span className="rounded-full bg-rose-100/20 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-rose-50">
                              Time collision
                            </span>
                            ) : null}
                            {!prayerConflict && !breakConflict && !meetingConflict ? (
                            <span className="rounded-full bg-emerald-100/18 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-50">
                              Clear slot
                            </span>
                            ) : null}
                          </div>
                          <p className="text-xs text-cyan-50/68">
                            {prayerConflict
                            ? `${prayerConflict.name} overlaps this meeting.`
                            : breakConflict
                              ? `${breakConflict.name} overlaps this meeting window.`
                              : meetingConflict
                              ? "Another meeting is booked in the same window."
                              : "Scheduling signal looks clear."}
                          </p>
                          </div>
                          {meeting.meetingLink ? (
                          <Link
                            href={meeting.meetingLink}
                            target="_blank"
                            rel="noreferrer"
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/10 text-cyan-50/70 transition hover:bg-white/15"
                            aria-label={`Open meeting link for ${meeting.title}`}
                          >
                            <ArrowUpRight className="h-4 w-4" />
                          </Link>
                          ) : (
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-cyan-50/35">
                            <ArrowUpRight className="h-4 w-4" />
                          </span>
                          )}
                        </div>
                        {isManager ? (
                          <div className="mt-3 flex items-center gap-3 border-t border-white/10 pt-3">
                          <button
                            type="button"
                            className="text-xs font-semibold uppercase tracking-[0.18em] text-red-50 transition hover:text-red-300"
                            onClick={() => startEditingMeeting(meeting)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="text-xs font-semibold uppercase tracking-[0.18em] text-red-50 transition hover:text-red-300"
                            onClick={() => void handleDeleteMeeting(meeting.id)}
                            disabled={deletingMeetingId === meeting.id}
                          >
                            {deletingMeetingId === meeting.id ? "Deleting..." : "Delete"}
                          </button>
                          </div>
                        ) : null}
                        </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="rounded-[24px] border border-white/20 bg-white/10 p-4 backdrop-blur-md">
              <div className="mb-5 space-y-1">
                <h3 className="font-display text-xl tracking-[-0.04em] text-white">Today’s timeline</h3>
                <p className="text-sm text-cyan-50/70">
                  {formatDateLabel(today)} · {meetingsToday.length} scheduled item{meetingsToday.length === 1 ? "" : "s"}
                </p>
              </div>
              {meetingsToday.length === 0 ? (
                <div className="rounded-[24px] border border-dashed border-white/20 bg-white/5 px-5 py-10 text-center">
                  <p className="font-semibold text-white">No meetings scheduled today</p>
                  <p className="mt-1 text-sm text-cyan-50/70">Use the planner to create the first meeting block.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {meetingsToday.map((meeting) => {
                    const prayerConflict = getPrayerOverlap(meeting.startTime, meeting.endTime, prayerBreaks);
                    const breakConflict = getBreakOverlap(meeting.startTime, meeting.endTime, otherBreaks);

                    return (
                      <div
                        key={meeting.id}
                        className={`grid gap-3.5 rounded-[22px] border p-3.5 lg:grid-cols-[102px_1fr] ${
                          meeting.conflictWithMeeting
                            ? "border-rose-200/40 bg-rose-100/10"
                            : prayerConflict || breakConflict
                              ? "border-amber-200/40 bg-amber-100/10"
                              : "border-white/10 bg-white/10"
                        }`}
                      >
                        <div className="rounded-[18px] border border-white/12 bg-white/10 px-3.5 py-3">
                          <p className="text-[11px] font-bold uppercase tracking-[0.24em] text-cyan-50/60">Time</p>
                          <p className="mt-2 text-lg font-semibold text-white">{formatClockLabel(meeting.startTime)}</p>
                          <p className="text-sm text-cyan-50/70">{formatClockLabel(meeting.endTime)}</p>
                        </div>

                        <div className="space-y-4">
                          <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
                            <div className="space-y-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-lg font-semibold tracking-[-0.03em] text-white">{meeting.title}</h3>
                                {prayerConflict ? (
                                  <span className="rounded-full bg-amber-100/20 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.2em] text-amber-50">
                                    Prayer overlap
                                  </span>
                                ) : null}
                                {breakConflict ? (
                                  <span className="rounded-full bg-cyan-100/18 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.2em] text-cyan-50">
                                    Break window
                                  </span>
                                ) : null}
                                {meeting.conflictWithMeeting ? (
                                  <span className="rounded-full bg-rose-100/20 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.2em] text-rose-50">
                                    Time collision
                                  </span>
                                ) : null}
                              </div>
                              <p className="text-sm text-cyan-50/70">
                                Organized by {meeting.organizerName} · {formatDateLabel(meeting.date)}
                              </p>
                            </div>

                            <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/10 px-3 py-2 text-xs font-semibold text-cyan-50/80">
                              <Clock3 className="h-3.5 w-3.5" />
                              {toMinutes(meeting.endTime) - toMinutes(meeting.startTime)} mins
                            </div>
                          </div>

                          {meeting.description ? (
                            <p className="max-w-3xl text-sm leading-6 text-cyan-50/80">{meeting.description}</p>
                          ) : (
                            <p className="text-sm text-cyan-50/60">No agenda notes added for this block.</p>
                          )}
                          {meeting.meetingLink ? (
                            <div>
                              <Link
                                href={meeting.meetingLink}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-2 text-sm font-semibold text-cyan-50 transition hover:text-white"
                              >
                                Open meeting link
                                <ArrowUpRight className="h-4 w-4" />
                              </Link>
                            </div>
                          ) : null}
                          {isManager ? (
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-50/75 transition hover:text-white"
                                onClick={() => startEditingMeeting(meeting)}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="text-xs font-semibold uppercase tracking-[0.18em] text-rose-100 transition hover:text-white"
                                onClick={() => void handleDeleteMeeting(meeting.id)}
                                disabled={deletingMeetingId === meeting.id}
                              >
                                {deletingMeetingId === meeting.id ? "Deleting..." : "Delete"}
                              </button>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
