"use client";

import { CalendarDays, Clock3, Plus, ShieldCheck, Trash2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  PageContainer,
  PageHeader,
  RoleLoadingState,
  SectionCard,
  StatCard,
} from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAppSession as useSession } from "@/lib/use-app-session";
import { cn } from "@/lib/utils";
import { updateWorkspaceSnapshot, useWorkspaceSlice } from "@/lib/workspace-store";

const OfficeNetworkSettings = dynamic(
  () =>
    import("@/components/settings/OfficeNetworkSettings").then((mod) => mod.OfficeNetworkSettings),
  {
    loading: () => (
      <div className="space-y-4">
        <div className="skeleton h-24 rounded-xl" />
        <div className="skeleton h-56 rounded-xl" />
      </div>
    ),
  },
);

type AuditItem = {
  id: string;
  action: string;
  targetType: string;
  note?: string;
  createdAt: string;
};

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
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? `${prefix}-${crypto.randomUUID()}`
    : `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

const selectClass =
  "flex h-9 w-full rounded-md border border-[var(--color-input)] bg-[var(--color-card)] px-3 py-1 text-base shadow-sm sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] disabled:cursor-not-allowed disabled:opacity-50";

export default function SettingsPage() {
  const searchParams = useSearchParams();
  const { data: session, status: sessionStatus } = useSession();
  const snapshot = {
    office: useWorkspaceSlice("office"),
    settings: useWorkspaceSlice("settings"),
  };
  const setSnapshot = updateWorkspaceSnapshot;
  const [form, setForm] = useState(snapshot.settings);
  // Kept as raw text so an emptied field doesn't snap to "0" mid-edit; only parsed
  // into a number (and validated) when the form is submitted.
  const [lateThresholdText, setLateThresholdText] = useState(
    String(snapshot.settings.lateThresholdMinutes),
  );
  const [remoteDaysText, setRemoteDaysText] = useState(String(snapshot.settings.remoteDaysPerWeek));
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState("");
  const [saveError, setSaveError] = useState("");
  const [hasLocalChanges, setHasLocalChanges] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [auditItems, setAuditItems] = useState<AuditItem[]>([]);

  const isManager =
    ["manager", "superadmin"].includes(session?.user?.role ?? "") ||
    session?.user?.effectiveRole === "manager";
  const isOwner = Boolean(
    session?.user?.isSupermanager || session?.user?.systemRole === "superadmin",
  );
  // PATCH /api/workspaces/current is owner-only (handleWorkspaceCurrent). Gate the
  // edit affordances on the same authority so a non-owner manager isn't invited to
  // type into a form the server will 403.
  const canEditSettings = isOwner;
  const fieldsLocked = !canEditSettings || !isEditing;

  useEffect(() => {
    if (!hasLocalChanges) {
      setForm(snapshot.settings);
      setLateThresholdText(String(snapshot.settings.lateThresholdMinutes));
      setRemoteDaysText(String(snapshot.settings.remoteDaysPerWeek));
    }
  }, [snapshot.settings, hasLocalChanges]);

  useEffect(() => {
    if (!isOwner) return;
    let cancelled = false;
    void (async () => {
      const response = await fetch("/api/audit-log", { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json();
      if (!cancelled) setAuditItems(data.logs ?? []);
    })();
    return () => {
      cancelled = true;
    };
  }, [isOwner, saveStatus]);

  const updateForm = (next: typeof form | ((current: typeof form) => typeof form)) => {
    setHasLocalChanges(true);
    setForm((current) => (typeof next === "function" ? next(current) : next));
  };

  const toggleWeekendDay = (day: number) => {
    updateForm((current) => {
      const exists = current.weekendDays.includes(day);
      return {
        ...current,
        weekendDays: exists
          ? current.weekendDays.filter((e) => e !== day)
          : [...current.weekendDays, day].sort((a, b) => a - b),
      };
    });
  };

  const handleSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const lateThresholdMinutes = Number(lateThresholdText);
    const remoteDaysPerWeek = Number(remoteDaysText);
    if (!Number.isFinite(lateThresholdMinutes) || lateThresholdMinutes < 0) {
      setSaveError("Enter a late threshold of 0 minutes or more.");
      setSaveStatus("error");
      setTimeout(() => setSaveStatus(""), 6000);
      return;
    }
    if (!Number.isFinite(remoteDaysPerWeek) || remoteDaysPerWeek < 0) {
      setSaveError("Enter a remote days per week value of 0 or more.");
      setSaveStatus("error");
      setTimeout(() => setSaveStatus(""), 6000);
      return;
    }
    setSaving(true);
    try {
      if (canEditSettings) {
        const response = await fetch("/api/workspaces/current", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            officeStartTime: form.officeStartTime,
            officeEndTime: form.officeEndTime,
            lateThresholdMinutes,
            weekendDays: form.weekendDays,
            remoteDaysPerWeek,
            requireManagerApproval: form.requireManagerApproval,
            scheduledBreaks: form.scheduledBreaks,
          }),
        });
        if (!response.ok) {
          const data = await response.json().catch(() => null);
          throw new Error(data?.error || "Failed to save.");
        }
        const data = await response.json();
        if (!data?.workspace) throw new Error("Save did not return the updated workspace.");
        const ws = data.workspace;
        const next = {
          officeStartTime: ws.officeStartTime ?? form.officeStartTime,
          officeEndTime: ws.officeEndTime ?? form.officeEndTime,
          lateThresholdMinutes: ws.lateThresholdMinutes ?? form.lateThresholdMinutes,
          weekendDays: Array.isArray(ws.weekendDays) ? ws.weekendDays : form.weekendDays,
          remoteDaysPerWeek: ws.remoteDaysPerWeek ?? form.remoteDaysPerWeek,
          requireManagerApproval: ws.requireManagerApproval ?? form.requireManagerApproval,
          requireRemoteReason: ws.requireRemoteReason ?? form.requireRemoteReason,
          requireLateReason: ws.requireLateReason ?? form.requireLateReason,
          scheduledBreaks: Array.isArray(ws.scheduledBreaks)
            ? ws.scheduledBreaks
            : form.scheduledBreaks,
        };
        setSnapshot((current) => ({ ...current, settings: next }));
        setForm(next);
        setLateThresholdText(String(next.lateThresholdMinutes));
        setRemoteDaysText(String(next.remoteDaysPerWeek));
      }
      setHasLocalChanges(false);
      setIsEditing(false);
      setSaveError("");
      setSaveStatus("success");
      setTimeout(() => setSaveStatus(""), 2500);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "");
      setSaveStatus("error");
      setTimeout(() => setSaveStatus(""), 6000);
    } finally {
      setSaving(false);
    }
  };

  const addSchedule = () => {
    const nextIndex = form.scheduledBreaks.filter((s) => s.category !== "prayer").length + 1;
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
    const nextIndex = form.scheduledBreaks.filter((s) => s.category === "prayer").length + 1;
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
  const updateSchedule = (
    index: number,
    field: "name" | "start" | "end" | "category",
    value: string,
  ) => {
    updateForm((current) => {
      const next = [...current.scheduledBreaks];
      next[index] = { ...next[index], [field]: value };
      return { ...current, scheduledBreaks: next };
    });
  };
  const removeSchedule = (index: number) => {
    updateForm((current) => ({
      ...current,
      scheduledBreaks: current.scheduledBreaks.filter((_, i) => i !== index),
    }));
  };
  const handleCancelEdit = () => {
    setForm(snapshot.settings);
    setLateThresholdText(String(snapshot.settings.lateThresholdMinutes));
    setRemoteDaysText(String(snapshot.settings.remoteDaysPerWeek));
    setHasLocalChanges(false);
    setSaveStatus("");
    setIsEditing(false);
  };

  const indexedSchedules = form.scheduledBreaks.map((schedule, index) => ({ schedule, index }));
  const prayerSchedules = indexedSchedules.filter(({ schedule }) => schedule.category === "prayer");
  const otherSchedules = indexedSchedules.filter(({ schedule }) => schedule.category !== "prayer");
  const officeWindowLabel = `${form.officeStartTime} – ${form.officeEndTime}`;
  const weekendLabels = WEEKDAY_OPTIONS.filter((day) => form.weekendDays.includes(day.value)).map(
    (day) => day.label,
  );
  const settingsRole = session?.user?.effectiveRole ?? session?.user?.role;
  const requestedTab = searchParams.get("tab");
  const defaultTab = requestedTab === "office-network" && isOwner ? "office-network" : "policy";
  const [activeTab, setActiveTab] = useState(defaultTab);

  useEffect(() => {
    if (requestedTab === "office-network" && isOwner) setActiveTab("office-network");
  }, [isOwner, requestedTab]);

  if (sessionStatus === "loading" || !settingsRole) {
    return (
      <RoleLoadingState title="Loading settings" description="Checking your workspace role." />
    );
  }

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Settings"
        title="Workspace Settings"
        description="Manage office hours, remote policy, and break schedules."
      />

      {!canEditSettings && (
        <div className="rounded-lg border border-[var(--color-warning-border)] bg-[var(--color-warning-muted)] px-4 py-3 text-sm text-[var(--color-warning-text)]">
          {isManager
            ? "You are viewing settings in read-only mode. Only the organization owner can change office settings."
            : "You are viewing settings in read-only mode because you are an employee."}
        </div>
      )}

      {canEditSettings && (
        <Card>
          <CardContent className="p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-[var(--color-foreground)]">
                  Settings edit mode
                </p>
                <p className="text-sm text-[var(--color-muted-foreground)]">
                  Settings are locked. Click Edit to make changes.
                </p>
              </div>
              <div
                className={cn(
                  "flex gap-2 rounded-md",
                  saveStatus === "success" && "animate-success-flash",
                )}
              >
                {isEditing ? (
                  <>
                    <Button type="button" variant="outline" size="sm" onClick={handleCancelEdit}>
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      form="workspace-settings-form"
                      size="sm"
                      disabled={saving}
                    >
                      {saving ? "Saving..." : "Save changes"}
                    </Button>
                  </>
                ) : (
                  // Disabled until the real workspace settings have hydrated — saving
                  // before hydration would overwrite them with seed defaults.
                  <Button
                    type="button"
                    size="sm"
                    disabled={!snapshot.office.onboardingComplete}
                    onClick={() => setIsEditing(true)}
                  >
                    Edit
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Office window" value={officeWindowLabel} icon={Clock3} tone="brand" />
        <StatCard
          label="Late threshold"
          value={`${form.lateThresholdMinutes} min`}
          icon={Clock3}
          tone="amber"
        />
        <StatCard
          label="Weekend days"
          value={String(form.weekendDays.length)}
          icon={CalendarDays}
          tone="sky"
        />
        <StatCard
          label="Approval"
          value={form.requireManagerApproval ? "Required" : "Open"}
          icon={ShieldCheck}
          tone="slate"
        />
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="policy">Policy</TabsTrigger>
          <TabsTrigger value="schedule">Schedule</TabsTrigger>
          {isOwner && <TabsTrigger value="office-network">Office Network</TabsTrigger>}
          {isOwner && <TabsTrigger value="audit">Audit</TabsTrigger>}
        </TabsList>

        <form id="workspace-settings-form" onSubmit={handleSave}>
          <TabsContent value="policy" className="space-y-5">
            <SectionCard
              title="Core policy"
              description="Set the operating window, remote allowance, and approval strictness."
            >
              <div className="grid gap-4 md:grid-cols-2">
                {[
                  {
                    id: "off-start",
                    label: "Office start time",
                    type: "time",
                    value: form.officeStartTime,
                    onChange: (v: string) =>
                      updateForm((current) => ({ ...current, officeStartTime: v })),
                  },
                  {
                    id: "off-end",
                    label: "Office end time",
                    type: "time",
                    value: form.officeEndTime,
                    onChange: (v: string) =>
                      updateForm((current) => ({ ...current, officeEndTime: v })),
                  },
                  {
                    id: "late-threshold",
                    label: "Late threshold (minutes)",
                    type: "number",
                    min: 0,
                    max: 1440,
                    value: lateThresholdText,
                    onChange: (v: string) => {
                      setHasLocalChanges(true);
                      setLateThresholdText(v);
                    },
                  },
                  {
                    id: "remote-days",
                    label: "Remote days per week",
                    type: "number",
                    min: 0,
                    max: 7,
                    value: remoteDaysText,
                    onChange: (v: string) => {
                      setHasLocalChanges(true);
                      setRemoteDaysText(v);
                    },
                  },
                ].map((field) => (
                  <div key={field.id} className="space-y-1.5">
                    <Label htmlFor={field.id}>{field.label}</Label>
                    <Input
                      id={field.id}
                      type={field.type}
                      min={field.min}
                      max={field.max}
                      value={field.value}
                      readOnly={fieldsLocked}
                      disabled={fieldsLocked}
                      onChange={(e) => field.onChange(e.target.value)}
                    />
                  </div>
                ))}
              </div>
              <div className="mt-4 space-y-1.5">
                <Label htmlFor="approval">Manager approval for late / remote</Label>
                <select
                  id="approval"
                  className={selectClass}
                  value={form.requireManagerApproval ? "yes" : "no"}
                  disabled={fieldsLocked}
                  onChange={(e) =>
                    updateForm((current) => ({
                      ...current,
                      requireManagerApproval: e.target.value === "yes",
                    }))
                  }
                >
                  <option value="yes">Required</option>
                  <option value="no">Not required</option>
                </select>
              </div>
            </SectionCard>

            {canEditSettings && (
              <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/30 px-4 py-3">
                <span
                  className={cn(
                    "text-sm font-medium",
                    saveStatus === "success"
                      ? "text-[var(--color-success-text)]"
                      : saveStatus === "error"
                        ? "text-[var(--color-danger-text)]"
                        : hasLocalChanges
                          ? "text-[var(--color-warning-text)]"
                          : "text-[var(--color-muted-foreground)]",
                  )}
                >
                  {saveStatus === "success"
                    ? "Saved successfully"
                    : saveStatus === "error"
                      ? saveError || "Failed to save settings"
                      : hasLocalChanges
                        ? "Unsaved changes"
                        : isEditing
                          ? "Editing enabled"
                          : "Settings are locked"}
                </span>
              </div>
            )}
          </TabsContent>

          <TabsContent value="schedule" className="space-y-5">
            <SectionCard
              title="Weekend policy"
              description="Days treated as non-working across attendance and schedule views."
            >
              <div className="grid gap-4 xl:grid-cols-[1.4fr_0.8fr]">
                <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/30 p-4">
                  <div className="space-y-1 mb-3">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">
                      Weekend selection
                    </p>
                    <p className="text-sm text-[var(--color-muted-foreground)]">
                      Selected days are excluded from attendance, leave, and report calculations.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {WEEKDAY_OPTIONS.map((day) => {
                      const selected = form.weekendDays.includes(day.value);
                      return (
                        <button
                          key={day.value}
                          type="button"
                          disabled={fieldsLocked}
                          onClick={() => toggleWeekendDay(day.value)}
                          className={cn(
                            "rounded-full border px-4 py-1.5 text-sm font-medium transition",
                            selected
                              ? "border-[var(--color-primary)]/40 bg-[var(--color-primary)]/10 text-[var(--color-primary-text)]"
                              : "border-[var(--color-border)] text-[var(--color-muted-foreground)] hover:border-[var(--color-primary)]/30 hover:text-[var(--color-foreground)]",
                            fieldsLocked && "cursor-default opacity-60",
                          )}
                          aria-pressed={selected}
                        >
                          {day.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/30 p-4 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <CalendarDays className="h-4 w-4 text-[var(--color-warning-text)]" />
                    <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">
                      Weekend rhythm
                    </p>
                  </div>
                  <p className="text-sm font-semibold text-[var(--color-foreground)]">
                    {weekendLabels.length > 0
                      ? weekendLabels.join(", ")
                      : "No weekend days selected"}
                  </p>
                  <p className="text-xs text-[var(--color-muted-foreground)]">
                    Count: {form.weekendDays.length}
                  </p>
                </div>
              </div>
            </SectionCard>

            <SectionCard
              title="Prayer reference times"
              description="Windows used by the schedule view to flag meeting overlaps."
              action={
                canEditSettings && isEditing ? (
                  <Button type="button" variant="outline" size="sm" onClick={addPrayerTime}>
                    <Plus className="h-3.5 w-3.5" />
                    Add prayer time
                  </Button>
                ) : null
              }
            >
              {prayerSchedules.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[var(--color-border)] bg-[var(--color-muted)]/30 py-8 text-center text-sm text-[var(--color-muted-foreground)]">
                  No prayer reference times defined
                </div>
              ) : (
                <div className="space-y-3">
                  {prayerSchedules.map(({ schedule, index }) => (
                    <div
                      key={schedule.id}
                      className="rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/30 p-3"
                    >
                      <div className="grid gap-2.5 md:grid-cols-12">
                        <div className="space-y-1.5 md:col-span-5">
                          <Label>Prayer name</Label>
                          <Input
                            value={schedule.name}
                            readOnly={fieldsLocked}
                            disabled={fieldsLocked}
                            onChange={(e) => updateSchedule(index, "name", e.target.value)}
                          />
                        </div>
                        <div className="space-y-1.5 md:col-span-3">
                          <Label>Start</Label>
                          <Input
                            type="time"
                            value={schedule.start}
                            readOnly={fieldsLocked}
                            disabled={fieldsLocked}
                            onChange={(e) => updateSchedule(index, "start", e.target.value)}
                          />
                        </div>
                        <div className="space-y-1.5 md:col-span-3">
                          <Label>End</Label>
                          <Input
                            type="time"
                            value={schedule.end}
                            readOnly={fieldsLocked}
                            disabled={fieldsLocked}
                            onChange={(e) => updateSchedule(index, "end", e.target.value)}
                          />
                        </div>
                        {canEditSettings && isEditing && (
                          <div className="md:col-span-1 flex items-end">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-9 w-full"
                              aria-label="Remove break"
                              onClick={() => removeSchedule(index)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>

            <SectionCard
              title="Scheduled breaks"
              description="Define recurring lunch, focus, or custom break windows."
              action={
                canEditSettings && isEditing ? (
                  <Button type="button" variant="outline" size="sm" onClick={addSchedule}>
                    <Plus className="h-3.5 w-3.5" />
                    Add break
                  </Button>
                ) : null
              }
            >
              {otherSchedules.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[var(--color-border)] bg-[var(--color-muted)]/30 py-8 text-center text-sm text-[var(--color-muted-foreground)]">
                  No scheduled breaks defined
                </div>
              ) : (
                <div className="space-y-3">
                  {otherSchedules.map(({ schedule, index }) => (
                    <div
                      key={schedule.id}
                      className="rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/30 p-3"
                    >
                      <div className="grid gap-2.5 md:grid-cols-12">
                        <div className="space-y-1.5 md:col-span-3">
                          <Label>Type</Label>
                          <select
                            className={selectClass}
                            value={schedule.category}
                            disabled={fieldsLocked}
                            onChange={(e) => updateSchedule(index, "category", e.target.value)}
                          >
                            <option value="lunch">Lunch</option>
                            <option value="focus">Focus</option>
                            <option value="other">Other</option>
                          </select>
                        </div>
                        <div className="space-y-1.5 md:col-span-4">
                          <Label>Label</Label>
                          <Input
                            value={schedule.name}
                            readOnly={fieldsLocked}
                            disabled={fieldsLocked}
                            onChange={(e) => updateSchedule(index, "name", e.target.value)}
                          />
                        </div>
                        <div className="space-y-1.5 md:col-span-2">
                          <Label>Start</Label>
                          <Input
                            type="time"
                            value={schedule.start}
                            readOnly={fieldsLocked}
                            disabled={fieldsLocked}
                            onChange={(e) => updateSchedule(index, "start", e.target.value)}
                          />
                        </div>
                        <div className="space-y-1.5 md:col-span-2">
                          <Label>End</Label>
                          <Input
                            type="time"
                            value={schedule.end}
                            readOnly={fieldsLocked}
                            disabled={fieldsLocked}
                            onChange={(e) => updateSchedule(index, "end", e.target.value)}
                          />
                        </div>
                        {canEditSettings && isEditing && (
                          <div className="md:col-span-1 flex items-end">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-9 w-full"
                              aria-label="Remove break"
                              onClick={() => removeSchedule(index)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>

            {canEditSettings && (
              <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/30 px-4 py-3">
                <span
                  className={cn(
                    "text-sm font-medium",
                    saveStatus === "success"
                      ? "text-[var(--color-success-text)]"
                      : saveStatus === "error"
                        ? "text-[var(--color-danger-text)]"
                        : hasLocalChanges
                          ? "text-[var(--color-warning-text)]"
                          : "text-[var(--color-muted-foreground)]",
                  )}
                >
                  {saveStatus === "success"
                    ? "Saved successfully"
                    : saveStatus === "error"
                      ? saveError || "Failed to save settings"
                      : hasLocalChanges
                        ? "Unsaved changes"
                        : isEditing
                          ? "Editing enabled"
                          : "Settings are locked"}
                </span>
              </div>
            )}
          </TabsContent>
        </form>

        {isOwner && (
          <TabsContent value="office-network">
            <OfficeNetworkSettings />
          </TabsContent>
        )}

        {isOwner && (
          <TabsContent value="audit">
            <SectionCard
              title="Audit trail"
              description="Recent sensitive actions. Only the organization owner can see this."
            >
              {auditItems.length ? (
                <div className="space-y-2.5">
                  {auditItems.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] px-4 py-3 text-sm"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <p className="font-semibold text-[var(--color-foreground)]">
                          {item.action.replaceAll("_", " ")}
                        </p>
                        <span className="text-xs text-[var(--color-muted-foreground)]">
                          {new Date(item.createdAt).toLocaleString("en-US", {
                            timeZone: snapshot.office.timezone || "Asia/Dhaka",
                          })}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs uppercase tracking-wider text-[var(--color-muted-foreground)]">
                        {item.targetType}
                      </p>
                      {item.note && (
                        <p className="mt-1.5 text-[var(--color-muted-foreground)]">{item.note}</p>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-[var(--color-border)] bg-[var(--color-muted)]/30 py-8 text-center text-sm text-[var(--color-muted-foreground)]">
                  No audit entries yet
                </div>
              )}
            </SectionCard>
          </TabsContent>
        )}
      </Tabs>
    </PageContainer>
  );
}
