"use client";

import {
  Archive,
  ArrowRight,
  CalendarDays,
  CircleDot,
  Flag,
  GitBranchPlus,
  Plus,
  UserRound,
  X,
} from "lucide-react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { ConfirmDialog, PageContainer, PageHeader } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useAppSession as useSession } from "@/lib/use-app-session";
import { cn } from "@/lib/utils";
import {
  type TaskPriority,
  type TaskRecord,
  type TaskStatus,
  updateWorkspaceSnapshot,
  useWorkspaceSlice,
} from "@/lib/workspace-store";

const COLUMNS = [
  {
    key: "backlog",
    label: "Backlog",
    headerClass: "text-[var(--color-muted-foreground)]",
    panelClass: "bg-[var(--color-muted)] border-[var(--color-border)]",
  },
  {
    key: "todo",
    label: "Todo",
    headerClass: "text-[var(--color-info-text)]",
    panelClass: "bg-[var(--color-info-surface)] border-[var(--color-info-border)]",
  },
  {
    key: "in_progress",
    label: "In progress",
    headerClass: "text-[var(--color-warning-text)]",
    panelClass: "bg-[var(--color-warning-surface)] border-[var(--color-warning-border)]",
  },
  {
    key: "done",
    label: "Done",
    headerClass: "text-[var(--color-success-text)]",
    panelClass: "bg-[var(--color-success-surface)] border-[var(--color-success-border)]",
  },
] as const satisfies ReadonlyArray<{
  key: TaskStatus;
  label: string;
  headerClass: string;
  panelClass: string;
}>;

const PRIORITY_CONFIG: Record<
  TaskPriority,
  { badgeClass: string; dotClass: string; label: string }
> = {
  low: {
    badgeClass:
      "bg-[var(--color-success-muted)] text-[var(--color-success-text)] ring-1 ring-[var(--color-success-border)]",
    dotClass: "bg-[var(--color-success-text)]",
    label: "Low",
  },
  medium: {
    badgeClass:
      "bg-[var(--color-info-muted)] text-[var(--color-info-text)] ring-1 ring-[var(--color-info-border)]",
    dotClass: "bg-[var(--color-info-text)]",
    label: "Medium",
  },
  high: {
    badgeClass:
      "bg-[var(--color-warning-muted)] text-[var(--color-warning-text)] ring-1 ring-[var(--color-warning-border)]",
    dotClass: "bg-[var(--color-warning-text)]",
    label: "High",
  },
  urgent: {
    badgeClass:
      "bg-[var(--color-danger-muted)] text-[var(--color-danger-text)] ring-1 ring-[var(--color-danger-border)]",
    dotClass: "bg-[var(--color-danger-text)]",
    label: "Urgent",
  },
};

const EMPTY_FORM = {
  title: "",
  description: "",
  priority: "medium" as TaskPriority,
  deadline: "",
  status: "backlog" as TaskStatus,
  assignedToName: "Workspace team",
};
const selectClass =
  "flex h-9 w-full rounded-md border border-[var(--color-input)] bg-[var(--color-card)] px-3 py-1 text-base shadow-sm sm:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-ring)] disabled:cursor-not-allowed disabled:opacity-50";

function formatDeadline(date: string) {
  return new Date(`${date}T00:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}
function getDaysUntilDeadline(deadline: string) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((new Date(`${deadline}T00:00:00`).getTime() - today.getTime()) / 86400000);
}
function getDeadlineTone(deadline: string, done: boolean) {
  if (done)
    return {
      label: `Closed · ${formatDeadline(deadline)}`,
      className: "bg-[var(--color-success-muted)] text-[var(--color-success-text)]",
    };
  const days = getDaysUntilDeadline(deadline);
  if (days < 0)
    return {
      label: `${Math.abs(days)}d overdue`,
      className: "bg-[var(--color-danger-muted)] text-[var(--color-danger-text)]",
    };
  if (days === 0)
    return {
      label: "Due today",
      className: "bg-[var(--color-warning-muted)] text-[var(--color-warning-text)]",
    };
  if (days === 1)
    return {
      label: "Due tomorrow",
      className: "bg-[var(--color-warning-muted)] text-[var(--color-warning-text)]",
    };
  return {
    label: `Due ${formatDeadline(deadline)}`,
    className: "bg-[var(--color-muted)] text-[var(--color-muted-foreground)]",
  };
}
function getIssueNumber(id: string) {
  return `ISSUE-${id.slice(-4).toUpperCase()}`;
}

export default function TaskboardPage() {
  const { data: session } = useSession();
  const snapshot = { tasks: useWorkspaceSlice("tasks") };
  const setSnapshot = updateWorkspaceSnapshot;
  const [showComposer, setShowComposer] = useState(false);
  const [archiveView, setArchiveView] = useState<"active" | "archived">("active");
  const [saving, setSaving] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  // Pointer-based drag (works for mouse, pen, and touch alike).
  const [drag, setDrag] = useState<{
    taskId: string;
    title: string;
    x: number;
    y: number;
    over: TaskStatus | null;
  } | null>(null);
  const dragRef = useRef<{
    taskId: string;
    from: TaskStatus;
    startX: number;
    startY: number;
    pointerId: number;
    active: boolean;
  } | null>(null);
  const suppressClickRef = useRef(false);
  const [retainedTask, setRetainedTask] = useState<TaskRecord | null>(null);
  const [issueDraft, setIssueDraft] = useState(EMPTY_FORM);
  const [composer, setComposer] = useState(EMPTY_FORM);
  const [errorText, setErrorText] = useState("");
  const [archiveConfirmId, setArchiveConfirmId] = useState<string | null>(null);
  // Kept out of the shared workspace snapshot: background realtime/5-min sync overwrites
  // snapshot.tasks with the active list, which would clobber this view otherwise.
  const [archivedTasks, setArchivedTasks] = useState<TaskRecord[]>([]);

  const currentRole = session?.user?.effectiveRole ?? session?.user?.role;
  const canManageTasks = currentRole === "manager" || currentRole === "superadmin";
  const canEditSelectedTask = canManageTasks && archiveView === "active";
  const tasks = archiveView === "archived" ? archivedTasks : snapshot.tasks;

  const orderedTasks = [...tasks].sort((a, b) => {
    const so =
      COLUMNS.findIndex((c) => c.key === a.status) -
      COLUMNS.findIndex((c) => c.key === b.status);
    if (so !== 0) return so;
    const dlo = a.deadline.localeCompare(b.deadline);
    if (dlo !== 0) return dlo;
    return a.title.localeCompare(b.title);
  });

  const selectedTask = orderedTasks.find((t) => t.id === selectedTaskId) ?? null;
  // `retainedTask` (set in the effect below) keeps the Sheet's content during its close animation.
  const drawerTask = selectedTask ?? retainedTask;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const response = await fetch(`/api/tasks?status=${archiveView}`, { cache: "no-store" });
      if (!response.ok || cancelled) return;
      const data = await response.json();
      if (cancelled || !Array.isArray(data.tasks)) return;
      if (archiveView === "archived") {
        setArchivedTasks(data.tasks as TaskRecord[]);
      } else {
        setSnapshot((c) => ({ ...c, tasks: data.tasks as TaskRecord[] }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [archiveView, setSnapshot]);

  // Managers assign by name; load real member names so the assignee field resolves to a
  // membership server-side (a free-typed name that matches no one stays team-wide/unassigned).
  const [memberNames, setMemberNames] = useState<string[]>([]);
  useEffect(() => {
    if (!canManageTasks) return;
    let cancelled = false;
    void (async () => {
      const response = await fetch("/api/manager/masterchart?status=active&pageSize=200", {
        cache: "no-store",
      });
      if (!response.ok || cancelled) return;
      const data = await response.json();
      const names = Array.isArray(data.data)
        ? data.data
            .map((m: { name?: string }) => m.name)
            .filter((n: unknown): n is string => typeof n === "string" && n.length > 0)
        : [];
      if (!cancelled) setMemberNames(Array.from(new Set(names)));
    })();
    return () => {
      cancelled = true;
    };
  }, [canManageTasks]);

  useEffect(() => {
    setSelectedTaskId(null);
    setShowComposer(false);
  }, [archiveView]);

  useEffect(() => {
    if (orderedTasks.length === 0) {
      setSelectedTaskId(null);
      return;
    }
    if (selectedTaskId && !orderedTasks.some((t) => t.id === selectedTaskId))
      setSelectedTaskId(null);
  }, [orderedTasks, selectedTaskId]);

  useEffect(() => {
    if (!selectedTask) return;
    setRetainedTask(selectedTask);
    setIssueDraft({
      title: selectedTask.title,
      description: selectedTask.description,
      priority: selectedTask.priority,
      deadline: selectedTask.deadline,
      status: selectedTask.status,
      assignedToName: selectedTask.assignedToName,
    });
    // Deliberately keyed on the id, not the `selectedTask` object: background sync
    // (realtime/5-min) replaces `tasks` with freshly parsed objects, changing
    // `selectedTask`'s identity even when nothing changed — resetting on that would
    // silently wipe unsaved edits in issueDraft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTaskId]);

  const handleCreateTask = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canManageTasks) {
      setErrorText("You do not have permission to create tasks.");
      return;
    }
    setSaving(true);
    setErrorText("");
    try {
      const response = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: composer.title,
          description: composer.description,
          priority: composer.priority,
          status: composer.status,
          deadline:
            composer.deadline || new Date(Date.now() + 86400000).toISOString().split("T")[0],
          assignedToName: composer.assignedToName,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setErrorText(data.error || "Failed to create task.");
        return;
      }
      const created = data.task as TaskRecord;
      setSnapshot((c) => ({ ...c, tasks: [created, ...c.tasks] }));
      setComposer(EMPTY_FORM);
      setSelectedTaskId(created.id);
      setShowComposer(false);
    } catch {
      setErrorText("Failed to create task.");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveIssue = async () => {
    if (!selectedTask) return;
    setBusyTaskId(selectedTask.id);
    setErrorText("");
    try {
      const response = await fetch(`/api/tasks/${selectedTask.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(canManageTasks ? issueDraft : { status: issueDraft.status }),
      });
      const data = await response.json();
      if (!response.ok) {
        setErrorText(data.error || "Failed to update task.");
        return;
      }
      setSnapshot((c) => ({
        ...c,
        tasks: c.tasks.map((t) => (t.id === selectedTask.id ? (data.task as TaskRecord) : t)),
      }));
    } catch {
      setErrorText("Failed to update task.");
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleArchiveTask = async (taskId: string) => {
    if (!canManageTasks) {
      setErrorText("You do not have permission to archive tasks.");
      return;
    }
    setBusyTaskId(taskId);
    setErrorText("");
    try {
      const response = await fetch(`/api/tasks/${taskId}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) {
        setErrorText(data.error || "Failed to archive task.");
        return;
      }
      setSnapshot((c) => ({ ...c, tasks: c.tasks.filter((t) => t.id !== taskId) }));
      if (selectedTaskId === taskId) setSelectedTaskId(null);
    } catch {
      setErrorText("Failed to archive task.");
    } finally {
      setBusyTaskId(null);
    }
  };

  const moveTask = async (taskId: string, targetStatus: TaskStatus) => {
    const taskToMove = snapshot.tasks.find((t) => t.id === taskId);
    if (!taskToMove || taskToMove.status === targetStatus) return;
    const originalStatus = taskToMove.status;
    setSnapshot((c) => ({
      ...c,
      tasks: c.tasks.map((t) => (t.id === taskId ? { ...t, status: targetStatus } : t)),
    }));
    const rollback = () =>
      setSnapshot((c) => ({
        ...c,
        tasks: c.tasks.map((t) => (t.id === taskId ? { ...t, status: originalStatus } : t)),
      }));
    try {
      const response = await fetch(`/api/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: targetStatus }),
      });
      const data = await response.json();
      if (!response.ok) {
        setErrorText(data.error || "Failed to move task.");
        rollback();
      }
    } catch {
      setErrorText("Failed to move task.");
      rollback();
    }
  };

  // Resolve which lane sits under a screen point (works for any pointer type).
  const laneUnderPoint = (x: number, y: number): TaskStatus | null => {
    const lane = document.elementFromPoint(x, y)?.closest("[data-lane]");
    const key = lane?.getAttribute("data-lane");
    return (COLUMNS.some((c) => c.key === key) ? key : null) as TaskStatus | null;
  };

  const onCardPointerDown = (task: TaskRecord) => (e: React.PointerEvent) => {
    suppressClickRef.current = false;
    if (archiveView !== "active") return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    dragRef.current = {
      taskId: task.id,
      from: task.status,
      startX: e.clientX,
      startY: e.clientY,
      pointerId: e.pointerId,
      active: false,
    };
  };

  const onCardPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    if (!d.active) {
      if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 6) return;
      d.active = true;
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(d.pointerId);
      } catch {
        /* ignore */
      }
    }
    const task = snapshot.tasks.find((t) => t.id === d.taskId);
    setDrag({
      taskId: d.taskId,
      title: task?.title ?? "",
      x: e.clientX,
      y: e.clientY,
      over: laneUnderPoint(e.clientX, e.clientY),
    });
  };

  const onCardPointerUp = (e: React.PointerEvent) => {
    const d = dragRef.current;
    dragRef.current = null;
    if (d?.active) {
      suppressClickRef.current = true;
      const over = laneUnderPoint(e.clientX, e.clientY);
      setDrag(null);
      if (over && over !== d.from) void moveTask(d.taskId, over);
    }
  };

  const onCardPointerCancel = () => {
    dragRef.current = null;
    setDrag(null);
  };

  return (
    <PageContainer variant="wide">
      {/* Shared by the composer and the edit drawer; a datalist is matched globally by id. */}
      <datalist id="assignee-options">
        <option value="Workspace team" />
        {memberNames.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <PageHeader
        eyebrow="Taskboard"
        title={canManageTasks ? "Taskboard" : "My Tasks"}
        description={
          canManageTasks
            ? "Kanban board for tracking workspace tasks. Archived tasks stay in history."
            : "View tasks assigned to you. You can update task status but not create or assign issues."
        }
        actions={
          canManageTasks && archiveView === "active" ? (
            <Button size="sm" onClick={() => setShowComposer((c) => !c)}>
              {showComposer ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {showComposer ? "Close" : "New task"}
            </Button>
          ) : null
        }
      />

      {canManageTasks && (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={archiveView === "active" ? "default" : "outline"}
            onClick={() => setArchiveView("active")}
          >
            Active tasks
          </Button>
          <Button
            size="sm"
            variant={archiveView === "archived" ? "default" : "outline"}
            onClick={() => setArchiveView("archived")}
          >
            Archived tasks
          </Button>
        </div>
      )}

      {showComposer && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--color-primary)]/10 text-[var(--color-primary-text)]">
                  <GitBranchPlus className="h-4 w-4" />
                </div>
                <CardTitle className="text-base">Create new task</CardTitle>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateTask} className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1.5 md:col-span-2">
                  <Label htmlFor="c-title">Task title</Label>
                  <Input
                    id="c-title"
                    value={composer.title}
                    onChange={(e) => setComposer((c) => ({ ...c, title: e.target.value }))}
                    placeholder="Fix attendance export for monthly reports"
                    required
                    maxLength={200}
                  />
                </div>
                <div className="space-y-1.5 md:col-span-2">
                  <Label htmlFor="c-desc">Description</Label>
                  <Textarea
                    id="c-desc"
                    value={composer.description}
                    onChange={(e) => setComposer((c) => ({ ...c, description: e.target.value }))}
                    placeholder="Add context, acceptance criteria, or notes for the team."
                    className="min-h-[6rem]"
                    maxLength={5000}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="c-assignee">Assignee</Label>
                  <Input
                    id="c-assignee"
                    list="assignee-options"
                    value={composer.assignedToName}
                    onChange={(e) => setComposer((c) => ({ ...c, assignedToName: e.target.value }))}
                    placeholder="Workspace team"
                  />
                  <p className="text-xs text-[var(--color-muted-foreground)]">
                    Pick a member to assign, or leave “Workspace team” for an unassigned task.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="c-deadline">Deadline</Label>
                  <Input
                    id="c-deadline"
                    type="date"
                    value={composer.deadline}
                    onChange={(e) => setComposer((c) => ({ ...c, deadline: e.target.value }))}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="c-priority">Priority</Label>
                  <select
                    id="c-priority"
                    className={selectClass}
                    value={composer.priority}
                    onChange={(e) =>
                      setComposer((c) => ({ ...c, priority: e.target.value as TaskPriority }))
                    }
                  >
                    {Object.entries(PRIORITY_CONFIG).map(([key, val]) => (
                      <option key={key} value={key}>
                        {val.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="c-lane">Start in lane</Label>
                  <select
                    id="c-lane"
                    className={selectClass}
                    value={composer.status}
                    onChange={(e) =>
                      setComposer((c) => ({ ...c, status: e.target.value as TaskStatus }))
                    }
                  >
                    {COLUMNS.map((col) => (
                      <option key={col.key} value={col.key}>
                        {col.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {errorText && (
                <p className="rounded-lg border border-[var(--color-danger-border)] bg-[var(--color-danger-muted)] px-3 py-2 text-sm text-[var(--color-danger-text)]">
                  {errorText}
                </p>
              )}
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setShowComposer(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={saving || !composer.title.trim()}>
                  {saving ? "Creating..." : "Create task"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {!showComposer && errorText && (
        <p className="rounded-lg border border-[var(--color-danger-border)] bg-[var(--color-danger-muted)] px-3 py-2 text-sm text-[var(--color-danger-text)]">
          {errorText}
        </p>
      )}

      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">
                Board view
              </p>
              <CardTitle className="mt-0.5 text-base">
                {archiveView === "archived" ? "Archived tasks" : "Workspace tasks"}
              </CardTitle>
            </div>
            <span className="rounded-full bg-[var(--color-muted)] px-3 py-1 text-xs font-semibold text-[var(--color-muted-foreground)]">
              {tasks.length} {archiveView === "archived" ? "archived" : "active"}
            </span>
          </div>
        </CardHeader>
        <CardContent>
          {orderedTasks.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[var(--color-border)] bg-[var(--color-muted)]/20 py-14 text-center">
              <p className="text-sm font-semibold text-[var(--color-foreground)]">
                No {archiveView === "archived" ? "archived" : "active"} tasks
              </p>
              <p className="mt-1 text-xs text-[var(--color-muted-foreground)]">
                {archiveView === "archived"
                  ? "Archived tasks will appear here."
                  : canManageTasks
                    ? "Create the first task to populate the board."
                    : "Tasks assigned to you will appear here."}
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3 md:flex-row md:snap-x md:overflow-x-auto md:pb-2 xl:grid xl:grid-cols-4 xl:gap-3 xl:overflow-visible">
              {COLUMNS.map((col) => {
                const laneTasks = orderedTasks.filter((t) => t.status === col.key);
                return (
                  <div
                    key={col.key}
                    data-lane={col.key}
                    className={cn(
                      "rounded-lg border p-3 transition-colors md:min-w-[min(100%,270px)] md:shrink-0 md:snap-start xl:min-w-0",
                      col.panelClass,
                      drag &&
                        drag.over === col.key &&
                        "ring-2 ring-[var(--color-primary)]/45 ring-offset-1 ring-offset-[var(--color-background)]",
                    )}
                  >
                    <div className="mb-2.5 flex items-center justify-between px-0.5">
                      <div className="flex items-center gap-1.5">
                        <CircleDot className={cn("h-3.5 w-3.5", col.headerClass)} />
                        <h3 className={cn("text-xs font-semibold", col.headerClass)}>
                          {col.label}
                        </h3>
                      </div>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-bold",
                          col.headerClass,
                          "bg-white/50",
                        )}
                      >
                        {laneTasks.length}
                      </span>
                    </div>

                    <div className="space-y-2">
                      {laneTasks.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-[var(--color-border)]/60 bg-white/30 py-6 text-center">
                          <p className="text-xs text-[var(--color-muted-foreground)]">Empty lane</p>
                        </div>
                      ) : (
                        laneTasks.map((task) => {
                          const deadlineTone = getDeadlineTone(
                            task.deadline,
                            task.status === "done",
                          );
                          const selected = selectedTaskId === task.id;
                          const isDragging = drag?.taskId === task.id;
                          return (
                            <button
                              key={task.id}
                              type="button"
                              aria-label={`${getIssueNumber(task.id)}: ${task.title} — open details`}
                              onPointerDown={onCardPointerDown(task)}
                              onPointerMove={onCardPointerMove}
                              onPointerUp={onCardPointerUp}
                              onPointerCancel={onCardPointerCancel}
                              onClick={() => {
                                if (suppressClickRef.current) {
                                  suppressClickRef.current = false;
                                  return;
                                }
                                setSelectedTaskId(task.id);
                              }}
                              className={cn(
                                "w-full select-none rounded-lg border bg-[var(--color-card)] p-3.5 text-left shadow-sm transition-[transform,box-shadow,border-color] duration-150 ease-[var(--ease-out-quart)]",
                                archiveView === "active" && "touch-none",
                                selected
                                  ? "border-[var(--color-primary)] shadow-md"
                                  : "border-[var(--color-border)] [@media(hover:hover)]:hover:-translate-y-0.5 [@media(hover:hover)]:hover:shadow-md",
                                isDragging
                                  ? "opacity-40 ring-2 ring-[var(--color-primary)]/30 cursor-grabbing"
                                  : archiveView === "active"
                                    ? "cursor-grab"
                                    : "cursor-pointer",
                              )}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-[10px] font-mono font-semibold text-[var(--color-muted-foreground)]">
                                    {getIssueNumber(task.id)}
                                  </p>
                                  <h4 className="mt-1 line-clamp-2 text-sm font-semibold leading-5 text-[var(--color-foreground)]">
                                    {task.title}
                                  </h4>
                                </div>
                                <ArrowRight
                                  className={cn(
                                    "h-3.5 w-3.5 shrink-0 text-[var(--color-muted-foreground)] transition",
                                    selected && "text-[var(--color-primary-text)] translate-x-0.5",
                                  )}
                                />
                              </div>
                              {task.description && (
                                <p className="mt-1.5 line-clamp-2 text-xs leading-5 text-[var(--color-muted-foreground)]">
                                  {task.description}
                                </p>
                              )}
                              <div className="mt-2.5 flex flex-wrap gap-1.5">
                                <span
                                  className={cn(
                                    "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                                    PRIORITY_CONFIG[task.priority].badgeClass,
                                  )}
                                >
                                  <span
                                    className={cn(
                                      "h-1.5 w-1.5 rounded-full",
                                      PRIORITY_CONFIG[task.priority].dotClass,
                                    )}
                                  />
                                  {PRIORITY_CONFIG[task.priority].label}
                                </span>
                                <span
                                  className={cn(
                                    "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                                    deadlineTone.className,
                                  )}
                                >
                                  <CalendarDays className="h-2.5 w-2.5" />
                                  {deadlineTone.label}
                                </span>
                              </div>
                              <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-[var(--color-border)]/50 pt-2">
                                <span className="inline-flex min-w-0 items-center gap-1 text-xs text-[var(--color-muted-foreground)]">
                                  <UserRound className="h-3 w-3 shrink-0" />
                                  <span className="truncate">{task.assignedToName}</span>
                                </span>
                                <span className="text-[10px] text-[var(--color-muted-foreground)]">
                                  by {task.assignedByName}
                                </span>
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Sheet
        open={!!selectedTask}
        onOpenChange={(open) => {
          if (!open) setSelectedTaskId(null);
        }}
      >
        <SheetContent side="right" className="flex w-full max-w-md flex-col gap-0 p-0">
          {drawerTask && (
            <>
              <div className="border-b border-[var(--color-border)] p-5 pr-12">
                <p className="font-mono text-xs font-semibold text-[var(--color-muted-foreground)]">
                  {getIssueNumber(drawerTask.id)}
                </p>
                <SheetTitle className="mt-0.5 truncate">{drawerTask.title}</SheetTitle>
                <SheetDescription className="sr-only">
                  {`Task ${getIssueNumber(drawerTask.id)} in the ${COLUMNS.find((c) => c.key === drawerTask.status)?.label ?? ""} lane`}
                </SheetDescription>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto p-5">
                <div className="space-y-1.5">
                  <Label>Task title</Label>
                  <Input
                    disabled={!canEditSelectedTask}
                    value={issueDraft.title}
                    onChange={(e) => setIssueDraft((c) => ({ ...c, title: e.target.value }))}
                    maxLength={200}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Description</Label>
                  <Textarea
                    disabled={!canEditSelectedTask}
                    value={issueDraft.description}
                    onChange={(e) => setIssueDraft((c) => ({ ...c, description: e.target.value }))}
                    className="min-h-[6rem] resize-y"
                    maxLength={5000}
                  />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="d-status">Status</Label>
                    <select
                      id="d-status"
                      className={selectClass}
                      disabled={archiveView === "archived"}
                      value={issueDraft.status}
                      onChange={(e) =>
                        setIssueDraft((c) => ({ ...c, status: e.target.value as TaskStatus }))
                      }
                    >
                      {COLUMNS.map((col) => (
                        <option key={col.key} value={col.key}>
                          {col.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="d-priority">Priority</Label>
                    <select
                      id="d-priority"
                      className={selectClass}
                      disabled={!canEditSelectedTask}
                      value={issueDraft.priority}
                      onChange={(e) =>
                        setIssueDraft((c) => ({ ...c, priority: e.target.value as TaskPriority }))
                      }
                    >
                      {Object.entries(PRIORITY_CONFIG).map(([key, val]) => (
                        <option key={key} value={key}>
                          {val.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Assignee</Label>
                    <Input
                      list="assignee-options"
                      disabled={!canEditSelectedTask}
                      value={issueDraft.assignedToName}
                      onChange={(e) =>
                        setIssueDraft((c) => ({ ...c, assignedToName: e.target.value }))
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Deadline</Label>
                    <Input
                      type="date"
                      disabled={!canEditSelectedTask}
                      value={issueDraft.deadline}
                      onChange={(e) => setIssueDraft((c) => ({ ...c, deadline: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-muted)]/30 px-4 py-3.5">
                  <div className="flex items-center gap-1.5 mb-2.5">
                    <Flag className="h-3.5 w-3.5 text-[var(--color-muted-foreground)]" />
                    <p className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted-foreground)]">
                      Task metadata
                    </p>
                  </div>
                  <div className="space-y-1.5 text-sm">
                    {[
                      { label: "Created by", value: drawerTask.assignedByName },
                      {
                        label: "Current lane",
                        value: COLUMNS.find((c) => c.key === drawerTask.status)?.label,
                      },
                      { label: "Deadline", value: formatDeadline(drawerTask.deadline) },
                    ].map(({ label, value }) => (
                      <p key={label} className="flex items-center justify-between gap-3">
                        <span className="text-[var(--color-muted-foreground)]">{label}</span>
                        <span className="font-medium text-[var(--color-foreground)]">{value}</span>
                      </p>
                    ))}
                  </div>
                </div>

                {errorText && (
                  <p className="rounded-lg border border-[var(--color-danger-border)] bg-[var(--color-danger-muted)] px-3 py-2 text-sm text-[var(--color-danger-text)]">
                    {errorText}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-[var(--color-border)] p-4">
                {canManageTasks && archiveView === "active" ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="border-[var(--color-danger-border)] text-[var(--color-danger-text)] hover:bg-[var(--color-danger-muted)]"
                    onClick={() => setArchiveConfirmId(drawerTask.id)}
                    disabled={busyTaskId === drawerTask.id}
                  >
                    <Archive className="h-3.5 w-3.5" />
                    Archive
                  </Button>
                ) : (
                  <span />
                )}
                {archiveView === "active" ? (
                  <Button
                    size="sm"
                    onClick={() => void handleSaveIssue()}
                    disabled={busyTaskId === drawerTask.id}
                  >
                    {busyTaskId === drawerTask.id ? "Saving..." : "Save changes"}
                  </Button>
                ) : (
                  <span className="rounded-full bg-[var(--color-muted)] px-3 py-1 text-xs font-semibold text-[var(--color-muted-foreground)]">
                    Archived record
                  </span>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      {drag && (
        <div
          className="pointer-events-none fixed z-[60] max-w-[16rem] -translate-x-1/2 -translate-y-1/2 truncate rounded-lg border border-[var(--color-primary)] bg-[var(--color-card)] px-3 py-2 text-xs font-semibold text-[var(--color-foreground)] shadow-lg"
          style={{ left: drag.x, top: drag.y }}
          aria-hidden
        >
          {drag.title}
        </div>
      )}

      <ConfirmDialog
        open={archiveConfirmId !== null}
        title="Archive task?"
        description="This moves the task to archived history. You can still view it in the archived tab."
        confirmLabel="Archive"
        cancelLabel="Cancel"
        danger
        onCancel={() => setArchiveConfirmId(null)}
        onConfirm={() => {
          if (archiveConfirmId) void handleArchiveTask(archiveConfirmId);
          setArchiveConfirmId(null);
        }}
      />
    </PageContainer>
  );
}
