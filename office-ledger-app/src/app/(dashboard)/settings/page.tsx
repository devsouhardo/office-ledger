"use client";

import { useEffect, useState } from "react";
import { useAppSession as useSession } from "@/lib/use-app-session";
import { CalendarDays, Clock3, CloudSun, ShieldCheck, Sparkles } from "lucide-react";
import { PageHeader, RoleLoadingState, SectionCard } from "@/components/app/ui";
import { useWorkspaceStore } from "@/lib/workspace-store";

type AuditItem = { id: string; action: string; targetType: string; note?: string; createdAt: string };

const WEEKDAY_OPTIONS = [
  { value: 0, label: "Sunday" },
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
] as const;

function createScheduleId(prefix: string) {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }

  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function SettingsPage() {
  const { data: session, status: sessionStatus } = useSession();
  const { snapshot, setSnapshot } = useWorkspaceStore();
  const [form, setForm] = useState(snapshot.settings);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState("");
  const [hasLocalChanges, setHasLocalChanges] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [auditItems, setAuditItems] = useState<AuditItem[]>([]);

  const isManager = ["manager", "superadmin"].includes(session?.user?.role ?? "") || session?.user?.effectiveRole === "manager";
  const isOwner = Boolean(session?.user?.isSupermanager || session?.user?.systemRole === "superadmin");
  const fieldsLocked = !isManager || !isEditing;

  useEffect(() => {
    if (!hasLocalChanges) {
      setForm(snapshot.settings);
    }
  }, [snapshot.settings, hasLocalChanges]);

  useEffect(() => {
    if (!isOwner) return;
    let cancelled = false;
    const loadAudit = async () => {
      const response = await fetch("/api/audit-log", { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json();
      if (!cancelled) setAuditItems(data.logs ?? []);
    };
    void loadAudit();
    return () => { cancelled = true; };
  }, [isOwner, saveStatus]);

  const updateForm = (
    next:
      | typeof form
      | ((current: typeof form) => typeof form),
  ) => {
    setHasLocalChanges(true);
    setForm((current) => (typeof next === "function" ? next(current) : next));
  };

  const toggleWeekendDay = (day: number) => {
    updateForm((current) => {
      const exists = current.weekendDays.includes(day);
      const nextWeekendDays = exists
        ? current.weekendDays.filter((entry) => entry !== day)
        : [...current.weekendDays, day].sort((left, right) => left - right);

      return {
        ...current,
        weekendDays: nextWeekendDays,
      };
    });
  };

  const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);

    try {
      if (isManager) {
        const response = await fetch("/api/workspaces/current", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            officeStartTime: form.officeStartTime,
            officeEndTime: form.officeEndTime,
            lateThresholdMinutes: form.lateThresholdMinutes,
            weekendDays: form.weekendDays,
            remoteDaysPerWeek: form.remoteDaysPerWeek,
            requireManagerApproval: form.requireManagerApproval,
            scheduledBreaks: form.scheduledBreaks,
          }),
        });

        if (!response.ok) {
          const data = await response.json().catch(() => null);
          throw new Error(data?.error || "Failed to save workspace times.");
        }

        const data = await response.json();
        if (data?.workspace) {
          setSnapshot((current) => ({
            ...current,
            settings: {
              officeStartTime: data.workspace.officeStartTime ?? form.officeStartTime,
              officeEndTime: data.workspace.officeEndTime ?? form.officeEndTime,
              lateThresholdMinutes: data.workspace.lateThresholdMinutes ?? form.lateThresholdMinutes,
              weekendDays: Array.isArray(data.workspace.weekendDays) ? data.workspace.weekendDays : form.weekendDays,
              remoteDaysPerWeek: data.workspace.remoteDaysPerWeek ?? form.remoteDaysPerWeek,
              requireManagerApproval: data.workspace.requireManagerApproval ?? form.requireManagerApproval,
              scheduledBreaks: Array.isArray(data.workspace.scheduledBreaks) ? data.workspace.scheduledBreaks : form.scheduledBreaks,
            },
          }));
          setForm({
            officeStartTime: data.workspace.officeStartTime ?? form.officeStartTime,
            officeEndTime: data.workspace.officeEndTime ?? form.officeEndTime,
            lateThresholdMinutes: data.workspace.lateThresholdMinutes ?? form.lateThresholdMinutes,
            weekendDays: Array.isArray(data.workspace.weekendDays) ? data.workspace.weekendDays : form.weekendDays,
            remoteDaysPerWeek: data.workspace.remoteDaysPerWeek ?? form.remoteDaysPerWeek,
            requireManagerApproval: data.workspace.requireManagerApproval ?? form.requireManagerApproval,
            scheduledBreaks: Array.isArray(data.workspace.scheduledBreaks) ? data.workspace.scheduledBreaks : form.scheduledBreaks,
          });
        }
      }

      setHasLocalChanges(false);
      setIsEditing(false);
      setSaveStatus("success");
      setTimeout(() => setSaveStatus(""), 2500);
    } catch {
      setSaveStatus("error");
      setTimeout(() => setSaveStatus(""), 2500);
    } finally {
      setSaving(false);
    }
  };

  const addSchedule = () => {
    const nextIndex = form.scheduledBreaks.filter((schedule) => schedule.category !== "prayer").length + 1;
    updateForm((current) => ({
      ...current,
      scheduledBreaks: [
        ...current.scheduledBreaks,
        {
          id: createScheduleId("break"),
          name: `Break ${nextIndex}`,
          start: "13:00",
          end: "13:30",
          category: "other",
        },
      ],
    }));
  };

  const addPrayerTime = () => {
    const nextIndex = form.scheduledBreaks.filter((schedule) => schedule.category === "prayer").length + 1;
    updateForm((current) => ({
      ...current,
      scheduledBreaks: [
        ...current.scheduledBreaks,
        {
          id: createScheduleId("prayer"),
          name: `Prayer time ${nextIndex}`,
          start: "13:00",
          end: "13:30",
          category: "prayer",
        },
      ],
    }));
  };

  const updateSchedule = (index: number, field: "name" | "start" | "end" | "category", value: string) => {
    updateForm((current) => {
      const next = [...current.scheduledBreaks];
      next[index] = { ...next[index], [field]: value };

      return { ...current, scheduledBreaks: next };
    });
  };

  const removeSchedule = (index: number) => {
    updateForm((current) => ({
      ...current,
      scheduledBreaks: current.scheduledBreaks.filter((_, itemIndex) => itemIndex !== index),
    }));
  };

  const handleCancelEdit = () => {
    setForm(snapshot.settings);
    setHasLocalChanges(false);
    setSaveStatus("");
    setIsEditing(false);
  };

  const indexedSchedules = form.scheduledBreaks.map((schedule, index) => ({ schedule, index }));
  const prayerSchedules = indexedSchedules.filter(({ schedule }) => schedule.category === "prayer");
  const otherSchedules = indexedSchedules.filter(({ schedule }) => schedule.category !== "prayer");
  const officeWindowLabel = `${form.officeStartTime} - ${form.officeEndTime}`;
  const weekendLabels = WEEKDAY_OPTIONS.filter((day) => form.weekendDays.includes(day.value)).map((day) => day.label);

  const settingsRole = session?.user?.effectiveRole ?? session?.user?.role;

  if (sessionStatus === "loading" || !settingsRole) {
    return <RoleLoadingState title="Loading settings" description="Checking your workspace role before showing settings controls." />;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <PageHeader
        eyebrow="Settings"
        title="Office settings"
        description="Control the office cadence, approval policy, weekend rhythm, and schedule references from one clearer command surface."
      />

      {!isManager ? (
        <div className="rounded-[24px] border border-amber-200 bg-amber-50 p-4 text-sm font-bold text-amber-700 shadow-[0_18px_36px_-28px_rgba(146,64,14,0.25)]">
          You are viewing settings in read-only mode because you are an employee.
        </div>
      ) : null}

      {isManager ? (
        <div className="flex flex-col gap-3 rounded-[24px] border border-white/70 bg-white/74 p-4 shadow-[0_18px_45px_-34px_rgba(17,34,69,0.28)] sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-bold text-slate-900">Settings edit mode</p>
            <p className="text-sm text-slate-500">Settings are locked by default. Click edit before changing office policy.</p>
          </div>
          <div className="flex gap-2">
            {isEditing ? (
              <>
                <button type="button" onClick={handleCancelEdit} className="cta-secondary px-4 py-2">Cancel</button>
                <button type="submit" form="workspace-settings-form" disabled={saving} className="cta-primary px-4 py-2">
                  {saving ? "Saving..." : "Save changes"}
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setIsEditing(true)} className="cta-primary px-4 py-2">Edit settings</button>
            )}
          </div>
        </div>
      ) : null}

      <section className="overflow-hidden rounded-[34px] border border-[#c4bddb] bg-[linear-gradient(135deg,rgba(17,17,34,0.96)_0%,rgba(50,52,103,0.95)_42%,rgba(10,88,92,0.9)_100%)] p-6 text-white shadow-[0_32px_80px_-38px_rgba(17,17,34,0.72)] sm:p-7">
        <div className="grid gap-6 xl:grid-cols-[1.2fr_1fr]">
          <div className="space-y-3">
            <p className="inline-flex w-fit items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.24em] text-cyan-100/75">
              <Sparkles className="h-3.5 w-3.5" />
              Workspace command surface
            </p>
            <div className="space-y-2">
              <h2 className="font-display text-3xl tracking-[-0.05em] sm:text-4xl">Policy, schedule, and team rhythm</h2>
              <p className="max-w-2xl text-sm leading-6 text-cyan-50/78">
                Changes here affect attendance windows, late handling, remote policy, weekends, and the schedule warnings used across the workspace.
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-[24px] border border-white/15 bg-white/10 p-4 backdrop-blur-md">
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-cyan-100/70">Office window</p>
              <p className="mt-2 font-display text-2xl tracking-[-0.05em]">{officeWindowLabel}</p>
            </div>
            <div className="rounded-[24px] border border-white/15 bg-white/10 p-4 backdrop-blur-md">
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-cyan-100/70">Late threshold</p>
              <p className="mt-2 font-display text-2xl tracking-[-0.05em]">{form.lateThresholdMinutes} min</p>
            </div>
            <div className="rounded-[24px] border border-white/15 bg-white/10 p-4 backdrop-blur-md">
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-cyan-100/70">Weekend days</p>
              <p className="mt-2 font-display text-2xl tracking-[-0.05em]">{form.weekendDays.length}</p>
            </div>
            <div className="rounded-[24px] border border-white/15 bg-white/10 p-4 backdrop-blur-md">
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-cyan-100/70">Approval policy</p>
              <p className="mt-2 font-display text-2xl tracking-[-0.05em]">{form.requireManagerApproval ? "Required" : "Open"}</p>
            </div>
          </div>
        </div>
      </section>

      <form id="workspace-settings-form" onSubmit={handleSave} className="space-y-6">
        <SectionCard
          title="Core policy"
          description="Set the operating window, remote allowance, and how strict late / remote attendance approval should be."
          className="border-[#c4bddb] bg-[linear-gradient(145deg,rgba(240,239,246,0.98)_0%,rgba(234,247,251,0.94)_100%)] shadow-[0_24px_60px_-36px_rgba(17,34,69,0.28)]"
        >
          <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="input-shell">
                <label className="input-label">Office start time</label>
                <input
                  className="input-control"
                  type="time"
                  value={form.officeStartTime}
                  readOnly={fieldsLocked}
                  onChange={(event) => updateForm({ ...form, officeStartTime: event.target.value })}
                />
              </div>
              <div className="input-shell">
                <label className="input-label">Office end time</label>
                <input
                  className="input-control"
                  type="time"
                  value={form.officeEndTime}
                  readOnly={fieldsLocked}
                  onChange={(event) => updateForm({ ...form, officeEndTime: event.target.value })}
                />
              </div>
              <div className="input-shell">
                <label className="input-label">Late threshold</label>
                <input
                  className="input-control"
                  type="number"
                  value={form.lateThresholdMinutes}
                  readOnly={fieldsLocked}
                  onChange={(event) => updateForm({ ...form, lateThresholdMinutes: Number(event.target.value) })}
                />
              </div>
              <div className="input-shell">
                <label className="input-label">Remote days per week</label>
                <input
                  className="input-control"
                  type="number"
                  value={form.remoteDaysPerWeek}
                  readOnly={fieldsLocked}
                  onChange={(event) => updateForm({ ...form, remoteDaysPerWeek: Number(event.target.value) })}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-1">
              <div className="rounded-[24px] border border-white/70 bg-white/72 p-4 shadow-[0_18px_34px_-28px_rgba(17,34,69,0.18)]">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,#6c5ba4_0%,#5356ac_100%)] text-white shadow-[0_14px_24px_-18px_rgba(65,54,99,0.45)]">
                    <Clock3 className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">Operating hours</p>
                    <p className="mt-1 font-semibold text-slate-900">{officeWindowLabel}</p>
                  </div>
                </div>
              </div>
              <div className="rounded-[24px] border border-white/70 bg-white/72 p-4 shadow-[0_18px_34px_-28px_rgba(17,34,69,0.18)]">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,#2aaad5_0%,#18dce7_100%)] text-white shadow-[0_14px_24px_-18px_rgba(10,88,92,0.4)]">
                    <CloudSun className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">Remote allowance</p>
                    <p className="mt-1 font-semibold text-slate-900">{form.remoteDaysPerWeek} days per week</p>
                  </div>
                </div>
              </div>
              <div className="rounded-[24px] border border-white/70 bg-white/72 p-4 shadow-[0_18px_34px_-28px_rgba(17,34,69,0.18)]">
                <div className="flex items-start gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,#0f848a_0%,#2aaad5_100%)] text-white shadow-[0_14px_24px_-18px_rgba(10,88,92,0.4)]">
                    <ShieldCheck className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">Approval</p>
                    <p className="mt-1 font-semibold text-slate-900">{form.requireManagerApproval ? "Late and remote require review" : "Late and remote flow automatically"}</p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 input-shell">
            <label className="input-label">Manager approval for late / remote</label>
            <select
              className="input-control"
              value={form.requireManagerApproval ? "yes" : "no"}
              disabled={fieldsLocked}
              onChange={(event) => updateForm({ ...form, requireManagerApproval: event.target.value === "yes" })}
            >
              <option value="yes">Required</option>
              <option value="no">Not required</option>
            </select>
          </div>
        </SectionCard>

        <SectionCard
          title="Weekend policy"
          description="Choose the days that should be treated as weekend days across attendance and schedule-related views."
          className="border-[#c4bddb] bg-[linear-gradient(145deg,rgba(255,247,229,0.95)_0%,rgba(240,239,246,0.92)_100%)] shadow-[0_24px_60px_-36px_rgba(17,34,69,0.24)]"
        >
          <div className="grid gap-4 xl:grid-cols-[1.2fr_0.9fr]">
            <div className="rounded-[28px] border border-white/80 bg-white/72 p-4 shadow-[0_18px_34px_-28px_rgba(17,34,69,0.2)]">
              <div className="space-y-1">
                <label className="input-label">Weekend selection</label>
                <p className="text-sm text-slate-500">
                  Selected days are treated as non-working days and excluded from attendance, leave, and report calculations.
                </p>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {WEEKDAY_OPTIONS.map((day) => {
                  const selected = form.weekendDays.includes(day.value);
                  return (
                    <button
                      key={day.value}
                      type="button"
                      disabled={fieldsLocked}
                      onClick={() => toggleWeekendDay(day.value)}
                      className={`rounded-full border px-4 py-2 text-sm font-semibold transition ${
                        selected
                          ? "border-[#6c5ba4]/30 bg-[#6c5ba4]/12 text-[#413663]"
                          : "border-slate-200 bg-white text-slate-600 hover:border-[#c4bddb] hover:text-[#413663]"
                      } ${fieldsLocked ? "cursor-default opacity-70" : ""}`}
                      aria-pressed={selected}
                    >
                      {day.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-[28px] border border-white/80 bg-white/72 p-4 shadow-[0_18px_34px_-28px_rgba(17,34,69,0.2)]">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[linear-gradient(135deg,#ffaa00_0%,#ee6123_100%)] text-white shadow-[0_14px_24px_-18px_rgba(153,102,0,0.42)]">
                  <CalendarDays className="h-5 w-5" />
                </span>
                <div className="space-y-2">
                  <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-slate-400">Weekend rhythm</p>
                  <p className="font-semibold text-slate-900">
                    {weekendLabels.length > 0 ? weekendLabels.join(", ") : "No weekend days selected"}
                  </p>
                  <p className="text-sm text-slate-500">
                    Current weekend count: {form.weekendDays.length}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </SectionCard>

        <SectionCard
          title="Prayer reference times"
          description="These windows are used by the schedule view to flag meeting overlaps before conflicts happen."
          className="border-[#c4bddb] bg-[linear-gradient(145deg,rgba(234,247,251,0.96)_0%,rgba(240,239,246,0.92)_100%)] shadow-[0_24px_60px_-36px_rgba(17,34,69,0.24)]"
          action={
            isManager && isEditing ? (
              <div className="flex items-center gap-2">
                <button type="button" onClick={addPrayerTime} className="cta-secondary px-3 py-1.5 text-sm">
                  Add prayer time
                </button>
              </div>
            ) : null
          }
        >
          <div className="space-y-4">
            {prayerSchedules.length === 0 ? (
              <div className="rounded-[24px] border border-dashed border-slate-200 bg-white/65 px-4 py-8 text-center text-sm text-slate-400">
                No prayer reference times defined
              </div>
            ) : (
              prayerSchedules.map(({ schedule, index }) => (
                <div key={schedule.id} className="rounded-[24px] border border-white/80 bg-white/78 p-4 shadow-[0_18px_34px_-28px_rgba(17,34,69,0.18)]">
                  <div className="grid gap-3 md:grid-cols-12">
                    <div className="input-shell md:col-span-5">
                      <label className="input-label">Prayer name</label>
                      <input className="input-control" value={schedule.name} readOnly={fieldsLocked} onChange={(event) => updateSchedule(index, "name", event.target.value)} />
                    </div>
                    <div className="input-shell md:col-span-3">
                      <label className="input-label">Start</label>
                      <input className="input-control" type="time" value={schedule.start} readOnly={fieldsLocked} onChange={(event) => updateSchedule(index, "start", event.target.value)} />
                    </div>
                    <div className="input-shell md:col-span-3">
                      <label className="input-label">End</label>
                      <input className="input-control" type="time" value={schedule.end} readOnly={fieldsLocked} onChange={(event) => updateSchedule(index, "end", event.target.value)} />
                    </div>
                    {isManager && isEditing ? (
                      <div className="md:col-span-1 flex items-end">
                        <button type="button" className="cta-ghost w-full" onClick={() => removeSchedule(index)}>
                          Remove
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              ))
            )}
          </div>
        </SectionCard>

        <SectionCard
          title="Other scheduled breaks"
          description="Define recurring lunch, focus, or custom break windows used by the shared schedule board."
          className="border-[#c4bddb] bg-[linear-gradient(145deg,rgba(240,239,246,0.96)_0%,rgba(255,247,229,0.92)_100%)] shadow-[0_24px_60px_-36px_rgba(17,34,69,0.24)]"
          action={
            isManager && isEditing ? (
              <button type="button" onClick={addSchedule} className="cta-secondary">
                Add break
              </button>
            ) : null
          }
        >
          <div className="space-y-4">
            {otherSchedules.length === 0 ? (
              <div className="rounded-[24px] border border-dashed border-slate-200 bg-white/65 px-4 py-8 text-center text-sm text-slate-400">
                No other schedules defined
              </div>
            ) : (
              otherSchedules.map(({ schedule, index }) => (
                <div key={schedule.id} className="rounded-[24px] border border-white/80 bg-white/78 p-4 shadow-[0_18px_34px_-28px_rgba(17,34,69,0.18)]">
                  <div className="grid gap-3 md:grid-cols-12">
                    <div className="input-shell md:col-span-3">
                      <label className="input-label">Type</label>
                      <select className="input-control" value={schedule.category} disabled={fieldsLocked} onChange={(event) => updateSchedule(index, "category", event.target.value)}>
                        <option value="lunch">Lunch</option>
                        <option value="focus">Focus</option>
                        <option value="other">Other</option>
                      </select>
                    </div>
                    <div className="input-shell md:col-span-4">
                      <label className="input-label">Label</label>
                      <input className="input-control" value={schedule.name} readOnly={fieldsLocked} onChange={(event) => updateSchedule(index, "name", event.target.value)} />
                    </div>
                    <div className="input-shell md:col-span-2">
                      <label className="input-label">Start</label>
                      <input className="input-control" type="time" value={schedule.start} readOnly={fieldsLocked} onChange={(event) => updateSchedule(index, "start", event.target.value)} />
                    </div>
                    <div className="input-shell md:col-span-2">
                      <label className="input-label">End</label>
                      <input className="input-control" type="time" value={schedule.end} readOnly={fieldsLocked} onChange={(event) => updateSchedule(index, "end", event.target.value)} />
                    </div>
                    {isManager && isEditing ? (
                      <div className="md:col-span-1 flex items-end">
                        <button type="button" className="cta-ghost w-full" onClick={() => removeSchedule(index)}>
                          Remove
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              ))
            )}
          </div>
        </SectionCard>

        {isManager ? (
          <div className="rounded-[20px] border border-white/70 bg-white/72 px-4 py-3">
            <span className={`text-sm font-bold ${
              saveStatus === "success"
                ? "text-emerald-600"
                : saveStatus === "error"
                  ? "text-rose-600"
                  : hasLocalChanges
                    ? "text-amber-700"
                    : "text-slate-400"
            }`}>
              {saveStatus === "success"
                ? "Saved successfully"
                : saveStatus === "error"
                  ? "Failed to save settings"
                  : hasLocalChanges
                    ? "Unsaved changes"
                    : isEditing
                      ? "Editing enabled"
                      : "Settings are locked"}
            </span>
          </div>
        ) : null}
      </form>

      {isOwner ? (
        <SectionCard
          title="Audit Trail"
          description="Recent sensitive actions. Only the organization owner can see this record."
          className="border-[#c4bddb] bg-[linear-gradient(145deg,rgba(240,239,246,0.96)_0%,rgba(234,247,251,0.92)_100%)]"
        >
          {auditItems.length ? (
            <div className="space-y-3">
              {auditItems.map((item) => (
                <div key={item.id} className="rounded-2xl border border-white/80 bg-white/78 px-4 py-3 text-sm text-slate-600">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <p className="font-semibold text-slate-900">{item.action.replaceAll("_", " ")}</p>
                    <span className="text-xs text-slate-400">{new Date(item.createdAt).toLocaleString()}</span>
                  </div>
                  <p className="mt-1 text-xs uppercase tracking-[0.18em] text-slate-400">{item.targetType}</p>
                  {item.note ? <p className="mt-2">{item.note}</p> : null}
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-[24px] border border-dashed border-slate-200 bg-white/65 px-4 py-8 text-center text-sm text-slate-400">
              No audit entries yet
            </div>
          )}
        </SectionCard>
      ) : null}
    </div>
  );
}
