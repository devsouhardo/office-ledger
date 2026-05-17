"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  ArrowRight,
  CalendarDays,
  CircleDot,
  Flag,
  GitBranchPlus,
  Plus,
  Archive,
  UserRound,
  X,
} from "lucide-react";
import { useAppSession as useSession } from "@/lib/use-app-session";
import { PageHeader, RoleLoadingState } from "@/components/app/ui";
import { useWorkspaceStore, type TaskPriority, type TaskRecord, type TaskStatus } from "@/lib/workspace-store";

const COLUMNS = [
  {
    key: "backlog",
    label: "Backlog",
    accent: "border-slate-300",
    badge: "bg-slate-100 text-slate-700",
    panel: "bg-slate-50/80",
  },
  {
    key: "todo",
    label: "Todo",
    accent: "border-sky-300",
    badge: "bg-sky-100 text-sky-700",
    panel: "bg-sky-50/70",
  },
  {
    key: "in_progress",
    label: "In progress",
    accent: "border-amber-300",
    badge: "bg-amber-100 text-amber-700",
    panel: "bg-amber-50/70",
  },
  {
    key: "done",
    label: "Done",
    accent: "border-emerald-300",
    badge: "bg-emerald-100 text-emerald-700",
    panel: "bg-emerald-50/70",
  },
] as const satisfies ReadonlyArray<{
  key: TaskStatus;
  label: string;
  accent: string;
  badge: string;
  panel: string;
}>;

const PRIORITY_CONFIG: Record<
  TaskPriority,
  { badge: string; dot: string; label: string }
> = {
  low: {
    badge: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
    dot: "bg-emerald-500",
    label: "Low",
  },
  medium: {
    badge: "bg-sky-50 text-sky-700 ring-1 ring-sky-200",
    dot: "bg-sky-500",
    label: "Medium",
  },
  high: {
    badge: "bg-amber-50 text-amber-700 ring-1 ring-amber-200",
    dot: "bg-amber-500",
    label: "High",
  },
  urgent: {
    badge: "bg-rose-50 text-rose-700 ring-1 ring-rose-200",
    dot: "bg-rose-600",
    label: "Urgent",
  },
};

const EMPTY_ISSUE_FORM = {
  title: "",
  description: "",
  priority: "medium" as TaskPriority,
  deadline: "",
  status: "backlog" as TaskStatus,
  assignedToName: "Workspace team",
};

function formatDeadline(date: string) {
  return new Date(`${date}T00:00:00`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
  });
}

function getDaysUntilDeadline(deadline: string) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const deadlineDate = new Date(`${deadline}T00:00:00`);
  const diffTime = deadlineDate.getTime() - today.getTime();
  return Math.ceil(diffTime / 86400000);
}

function formatDeadlineTone(deadline: string, done: boolean) {
  if (done) {
    return { label: `Closed · ${formatDeadline(deadline)}`, className: "bg-emerald-50 text-emerald-700" };
  }

  const days = getDaysUntilDeadline(deadline);
  if (days < 0) {
    return { label: `${Math.abs(days)}d overdue`, className: "bg-rose-50 text-rose-700" };
  }
  if (days === 0) {
    return { label: "Due today", className: "bg-amber-50 text-amber-700" };
  }
  if (days === 1) {
    return { label: "Due tomorrow", className: "bg-amber-50 text-amber-700" };
  }
  return { label: `Due ${formatDeadline(deadline)}`, className: "bg-slate-100 text-slate-700" };
}

function getIssueNumber(taskId: string) {
  return `ISSUE-${taskId.slice(-4).toUpperCase()}`;
}

export default function TaskboardPage() {
  const { data: session, status: sessionStatus } = useSession();
  const { snapshot, setSnapshot } = useWorkspaceStore();
  const [showComposer, setShowComposer] = useState(false);
  const [archiveView, setArchiveView] = useState<"active" | "archived">("active");
  const [saving, setSaving] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [draggedTaskId, setDraggedTaskId] = useState<string | null>(null); // New state for drag-and-drop tracking
  const [issueDraft, setIssueDraft] = useState(EMPTY_ISSUE_FORM);
  const [composer, setComposer] = useState(EMPTY_ISSUE_FORM);
  const [errorText, setErrorText] = useState("");

  const currentRole = session?.user?.effectiveRole ?? session?.user?.role;
  const canManageTasks = currentRole === "manager" || currentRole === "superadmin";
  const canEditSelectedTask = canManageTasks && archiveView === "active";
  const tasks = snapshot.tasks;

  const orderedTasks = useMemo(
    () =>
      [...tasks].sort((left, right) => {
        const statusOrder = COLUMNS.findIndex((column) => column.key === left.status) - COLUMNS.findIndex((column) => column.key === right.status);
        if (statusOrder !== 0) return statusOrder;
        const deadlineOrder = left.deadline.localeCompare(right.deadline);
        if (deadlineOrder !== 0) return deadlineOrder;
        return left.title.localeCompare(right.title);
      }),
    [tasks],
  );

  const selectedTask = orderedTasks.find((task) => task.id === selectedTaskId) ?? null;

  useEffect(() => {
    let cancelled = false;

    const loadTasks = async () => {
      try {
        const response = await fetch(`/api/tasks?status=${archiveView}`, { cache: "no-store" });
        if (!response.ok) return;
        const data = await response.json();
        if (cancelled || !Array.isArray(data.tasks)) return;

        setSnapshot((current) => ({
          ...current,
          tasks: data.tasks as TaskRecord[],
        }));
      } catch {
        return;
      }
    };

    void loadTasks();
    return () => {
      cancelled = true;
    };
  }, [archiveView, setSnapshot]);

  useEffect(() => {
    setSelectedTaskId(null);
    setShowComposer(false);
  }, [archiveView]);

  useEffect(() => {
    if (orderedTasks.length === 0) {
      setSelectedTaskId(null);
      return;
    }

    if (selectedTaskId && !orderedTasks.some((task) => task.id === selectedTaskId)) {
      setSelectedTaskId(null);
    }
  }, [orderedTasks, selectedTaskId]);

  useEffect(() => {
    if (!selectedTask) {
      return;
    }

    setIssueDraft({
      title: selectedTask.title,
      description: selectedTask.description,
      priority: selectedTask.priority,
      deadline: selectedTask.deadline,
      status: selectedTask.status,
      assignedToName: selectedTask.assignedToName,
    });
  }, [selectedTask]);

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
          deadline: composer.deadline || new Date(Date.now() + 86400000).toISOString().split("T")[0],
          assignedToName: composer.assignedToName,
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        setErrorText(data.error || "Failed to create task.");
        return;
      }

      const createdTask = data.task as TaskRecord;
      setSnapshot((current) => ({
        ...current,
        tasks: [createdTask, ...current.tasks],
      }));
      setComposer(EMPTY_ISSUE_FORM);
      setSelectedTaskId(createdTask.id);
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

      setSnapshot((current) => ({
        ...current,
        tasks: current.tasks.map((task) => (task.id === selectedTask.id ? (data.task as TaskRecord) : task)),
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

      setSnapshot((current) => ({
        ...current,
        tasks: current.tasks.filter((task) => task.id !== taskId),
      }));
      if (selectedTaskId === taskId) {
        setSelectedTaskId(null);
      }
    } catch {
      setErrorText("Failed to archive task.");
    } finally {
      setBusyTaskId(null);
    }
  };

  // Drag and drop handler
  const handleDropTask = async (event: React.DragEvent, targetStatus: TaskStatus) => {
    event.preventDefault();
    const taskId = event.dataTransfer.getData("text/plain");
    
    if (!taskId) return;

    const taskToMove = snapshot.tasks.find((t) => t.id === taskId);
    // If the task doesn't exist or is already in the target column, do nothing
    if (!taskToMove || taskToMove.status === targetStatus) return;

    // 1. Optimistic Update (update UI instantly)
    const originalTasks = [...snapshot.tasks];
    setSnapshot((current) => ({
      ...current,
      tasks: current.tasks.map((task) =>
        task.id === taskId ? { ...task, status: targetStatus } : task
      ),
    }));

    // 2. Persist change to database
    try {
      const response = await fetch(`/api/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: targetStatus }),
      });
      const data = await response.json();
      
      // 3. Revert if the server call fails
      if (!response.ok) {
        setErrorText(data.error || "Failed to move task.");
        setSnapshot((current) => ({ ...current, tasks: originalTasks }));
      }
    } catch {
      setErrorText("Failed to move task. Please check your connection.");
      setSnapshot((current) => ({ ...current, tasks: originalTasks }));
    }
  };

  if (sessionStatus === "loading" || !currentRole) {
    return <RoleLoadingState title="Loading taskboard" description="Checking your workspace role before showing task controls." />;
  }

  return (
    <div className="mx-auto max-w-[1480px] space-y-8">
      <PageHeader
        eyebrow="Taskboard"
        title={canManageTasks ? "Taskboard" : "My Tasks"}
        description={canManageTasks ? "A Kanban-style board for tracking active workspace tasks. Archived tasks stay preserved in history." : "View tasks assigned to you. Employees can update task status but cannot create or assign workspace issues."}
        actions={
          canManageTasks && archiveView === "active" ? (
            <button className="cta-primary flex items-center gap-2" type="button" onClick={() => setShowComposer((current) => !current)}>
              {showComposer ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {showComposer ? "Close task form" : "New task"}
            </button>
          ) : null
        }
      />

      {canManageTasks ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={archiveView === "active" ? "cta-primary" : "cta-secondary"} onClick={() => setArchiveView("active")}>
            Active tasks
          </button>
          <button type="button" className={archiveView === "archived" ? "cta-primary" : "cta-secondary"} onClick={() => setArchiveView("archived")}>
            Archived tasks
          </button>
        </div>
      ) : null}

      {showComposer ? (
        <section className="surface-card p-5 sm:p-6">
          <div className="mb-5 flex items-center justify-between gap-3">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-cyan-700">Create task</p>
              <h2 className="font-display mt-1 text-xl tracking-[-0.04em] text-slate-900">Create a new task</h2>
            </div>
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-cyan-50 text-cyan-700 ring-1 ring-cyan-100">
              <GitBranchPlus className="h-5 w-5" />
            </span>
          </div>

          <form onSubmit={handleCreateTask} className="space-y-5">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="input-shell md:col-span-2">
                <label className="input-label">Task title</label>
                <input
                  className="input-control"
                  value={composer.title}
                  onChange={(event) => setComposer((current) => ({ ...current, title: event.target.value }))}
                  placeholder="Fix attendance export for monthly reports"
                  required
                />
              </div>
              <div className="input-shell md:col-span-2">
                <label className="input-label">Description</label>
                <textarea
                  className="input-control min-h-28 resize-y"
                  value={composer.description}
                  onChange={(event) => setComposer((current) => ({ ...current, description: event.target.value }))}
                  placeholder="Add context, acceptance criteria, or any notes for the team."
                />
              </div>
              <div className="input-shell">
                <label className="input-label">Assignee</label>
                <input
                  className="input-control"
                  value={composer.assignedToName}
                  onChange={(event) => setComposer((current) => ({ ...current, assignedToName: event.target.value }))}
                  placeholder="Workspace team"
                />
              </div>
              <div className="input-shell">
                <label className="input-label">Deadline</label>
                <input
                  className="input-control"
                  type="date"
                  value={composer.deadline}
                  onChange={(event) => setComposer((current) => ({ ...current, deadline: event.target.value }))}
                  required
                />
              </div>
              <div className="input-shell">
                <label className="input-label">Priority</label>
                <select
                  className="input-control"
                  value={composer.priority}
                  onChange={(event) => setComposer((current) => ({ ...current, priority: event.target.value as TaskPriority }))}
                >
                  {Object.entries(PRIORITY_CONFIG).map(([key, value]) => (
                    <option key={key} value={key}>
                      {value.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="input-shell">
                <label className="input-label">Start in lane</label>
                <select
                  className="input-control"
                  value={composer.status}
                  onChange={(event) => setComposer((current) => ({ ...current, status: event.target.value as TaskStatus }))}
                >
                  {COLUMNS.map((column) => (
                    <option key={column.key} value={column.key}>
                      {column.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {errorText ? (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
                {errorText}
              </div>
            ) : null}

            <div className="flex justify-end gap-3">
              <button className="cta-secondary" type="button" onClick={() => setShowComposer(false)}>
                Cancel
              </button>
              <button className="cta-primary" type="submit" disabled={saving || !composer.title.trim()}>
                {saving ? "Creating..." : "Create task"}
              </button>
            </div>
          </form>
        </section>
      ) : null}

      {!showComposer && errorText ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
          {errorText}
        </div>
      ) : null}

      <section className="surface-card overflow-hidden p-4 sm:p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-slate-500">Board view</p>
            <h2 className="font-display mt-1 text-xl tracking-[-0.04em] text-slate-900">{archiveView === "archived" ? "Archived tasks" : "Workspace tasks"}</h2>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
            {tasks.length} {archiveView === "archived" ? "archived" : "active"}
          </span>
        </div>

          {orderedTasks.length === 0 ? (
            <div className="rounded-[28px] border border-dashed border-slate-200 bg-slate-50/80 px-5 py-16 text-center">
              <p className="font-semibold text-slate-900">No active tasks</p>
              <p className="mt-1 text-sm text-slate-500">{archiveView === "archived" ? "Archived tasks will appear here for manager history." : canManageTasks ? "Create the first task and it will appear in the board lanes." : "Tasks assigned to you will appear here."}</p>
            </div>
          ) : (
            <div className="overflow-x-auto pb-2">
              <div className="grid min-w-[1100px] grid-cols-5 gap-4">
                {COLUMNS.map((column) => {
                  const laneTasks = orderedTasks.filter((task) => task.status === column.key);

                  return (
                    <div 
                      key={column.key} 
                      className={`rounded-[26px] border ${column.accent} ${column.panel} p-3 transition-colors`}
                      // Column Drop Events
                      onDragOver={(e) => {
                        // Prevent default is required to allow dropping
                        if (archiveView === "active") {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                        }
                      }}
                      onDrop={(e) => {
                        if (archiveView === "active") {
                          void handleDropTask(e, column.key);
                        }
                      }}
                    >
                      <div className="mb-3 flex items-center justify-between gap-3 px-1">
                        <div className="flex items-center gap-2">
                          <CircleDot className="h-4 w-4 text-slate-500" />
                          <h3 className="text-sm font-semibold text-slate-900">{column.label}</h3>
                        </div>
                        <span className={`rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] ${column.badge}`}>
                          {laneTasks.length}
                        </span>
                      </div>

                      <div className="space-y-3">
                        {laneTasks.length === 0 ? (
                          <div className="rounded-[22px] border border-dashed border-slate-200 bg-white/70 px-4 py-8 text-center text-sm text-slate-400">
                            Drop tasks here
                          </div>
                        ) : (
                          laneTasks.map((task) => {
                            const deadlineTone = formatDeadlineTone(task.deadline, task.status === "done");
                            const selected = selectedTaskId === task.id;
                            const isDragging = draggedTaskId === task.id;

                            return (
                              <button
                                key={task.id}
                                type="button"
                                // Make card draggable only if viewing active tasks
                                draggable={archiveView === "active"}
                                onDragStart={(e) => {
                                  setDraggedTaskId(task.id);
                                  e.dataTransfer.setData("text/plain", task.id);
                                  e.dataTransfer.effectAllowed = "move";
                                }}
                                onDragEnd={() => setDraggedTaskId(null)}
                                onClick={() => setSelectedTaskId(task.id)}
                                className={`w-full rounded-[22px] border bg-white px-4 py-4 text-left shadow-sm transition ${
                                  selected
                                    ? "border-slate-900 shadow-[0_18px_38px_-26px_rgba(15,23,42,0.6)]"
                                    : "border-slate-200 hover:-translate-y-0.5 hover:border-slate-300 hover:shadow-[0_18px_38px_-26px_rgba(15,23,42,0.25)]"
                                } ${isDragging ? "opacity-40 ring-2 ring-slate-400 cursor-grabbing" : archiveView === "active" ? "cursor-grab" : "cursor-pointer"}`}
                              >
                                <div className="flex items-start justify-between gap-3">
                                  <div className="min-w-0">
                                    <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-slate-400">
                                      {getIssueNumber(task.id)}
                                    </p>
                                    <h4 className="mt-1 line-clamp-2 text-sm font-semibold leading-6 text-slate-900">
                                      {task.title}
                                    </h4>
                                  </div>
                                  <ArrowRight className={`h-4 w-4 shrink-0 text-slate-300 transition ${selected ? "translate-x-0.5 text-slate-600" : ""}`} />
                                </div>

                                {task.description ? (
                                  <p className="mt-2 line-clamp-2 text-sm leading-6 text-slate-500">{task.description}</p>
                                ) : null}

                                <div className="mt-3 flex flex-wrap gap-2">
                                  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] ${PRIORITY_CONFIG[task.priority].badge}`}>
                                    <span className={`h-1.5 w-1.5 rounded-full ${PRIORITY_CONFIG[task.priority].dot}`} />
                                    {PRIORITY_CONFIG[task.priority].label}
                                  </span>
                                  <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] ${deadlineTone.className}`}>
                                    <CalendarDays className="h-3 w-3" />
                                    {deadlineTone.label}
                                  </span>
                                </div>

                                <div className="mt-3 flex items-center justify-between gap-3 border-t border-slate-100 pt-3">
                                  <span className="inline-flex min-w-0 items-center gap-1.5 text-xs font-medium text-slate-500">
                                    <UserRound className="h-3.5 w-3.5 shrink-0" />
                                    <span className="truncate">{task.assignedToName}</span>
                                  </span>
                                  <span className="text-[11px] font-medium text-slate-400">by {task.assignedByName}</span>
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
            </div>
          )}
        </section>

      {selectedTask ? (
        <>
          <div className="fixed inset-0 z-40 bg-black/20 transition-opacity" onClick={() => setSelectedTaskId(null)} />
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-[32px] bg-white p-6 shadow-2xl">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.28em] text-slate-500">
                    {getIssueNumber(selectedTask.id)}
                  </p>
                  <h2 className="mt-1 font-display text-2xl tracking-[-0.04em] text-slate-900">{selectedTask.title}</h2>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedTaskId(null)}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50"
                    aria-label="Close task"
                  >
                    <X className="h-4 w-4" />
                  </button>
                  {canManageTasks && archiveView === "active" ? (
                    <button
                      type="button"
                      onClick={() => void handleArchiveTask(selectedTask.id)}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-100"
                      disabled={busyTaskId === selectedTask.id}
                      aria-label={`Archive ${selectedTask.title}`}
                    >
                      <Archive className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="mt-5 space-y-4">
                <div className="input-shell">
                  <label className="input-label">Task title</label>
                  <input
                    className="input-control"
                    disabled={!canEditSelectedTask}
                    value={issueDraft.title}
                    onChange={(event) => setIssueDraft((current) => ({ ...current, title: event.target.value }))}
                  />
                </div>

                <div className="input-shell">
                  <label className="input-label">Description</label>
                  <textarea
                    className="input-control min-h-10 resize-y"
                    disabled={!canEditSelectedTask}
                    value={issueDraft.description}
                    onChange={(event) => setIssueDraft((current) => ({ ...current, description: event.target.value }))}
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="input-shell">
                    <label className="input-label">Status</label>
                    <select
                      className="input-control"
                      disabled={archiveView === "archived"}
                      value={issueDraft.status}
                      onChange={(event) => setIssueDraft((current) => ({ ...current, status: event.target.value as TaskStatus }))}
                    >
                      {COLUMNS.map((column) => (
                        <option key={column.key} value={column.key}>
                          {column.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="input-shell">
                    <label className="input-label">Priority</label>
                    <select
                      className="input-control"
                      disabled={!canEditSelectedTask}
                      value={issueDraft.priority}
                      onChange={(event) => setIssueDraft((current) => ({ ...current, priority: event.target.value as TaskPriority }))}
                    >
                      {Object.entries(PRIORITY_CONFIG).map(([key, value]) => (
                        <option key={key} value={key}>
                          {value.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="input-shell">
                    <label className="input-label">Assignee</label>
                    <input
                      className="input-control"
                      disabled={!canEditSelectedTask}
                      value={issueDraft.assignedToName}
                      onChange={(event) => setIssueDraft((current) => ({ ...current, assignedToName: event.target.value }))}
                    />
                  </div>

                  <div className="input-shell">
                    <label className="input-label">Deadline</label>
                    <input
                      className="input-control"
                      disabled={!canEditSelectedTask}
                      type="date"
                      value={issueDraft.deadline}
                      onChange={(event) => setIssueDraft((current) => ({ ...current, deadline: event.target.value }))}
                    />
                  </div>
                </div>

                <div className="rounded-[24px] border border-slate-200 bg-slate-50/80 px-4 py-4">
                  <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">
                    <Flag className="h-3.5 w-3.5" />
                    Task metadata
                  </div>
                  <div className="mt-3 space-y-2 text-sm text-slate-600">
                    <p className="flex items-center justify-between gap-3">
                      <span>Created by</span>
                      <span className="font-semibold text-slate-900">{selectedTask.assignedByName}</span>
                    </p>
                    <p className="flex items-center justify-between gap-3">
                      <span>Current lane</span>
                      <span className="font-semibold text-slate-900">{COLUMNS.find((column) => column.key === selectedTask.status)?.label}</span>
                    </p>
                    <p className="flex items-center justify-between gap-3">
                      <span>Deadline</span>
                      <span className="font-semibold text-slate-900">{formatDeadline(selectedTask.deadline)}</span>
                    </p>
                  </div>
                </div>

                {errorText ? (
                  <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700">
                    {errorText}
                  </div>
                ) : null}

                <div className="flex flex-wrap justify-end gap-3">
                  {archiveView === "active" ? (
                    <button
                      type="button"
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
                      onClick={() => void handleSaveIssue()}
                      disabled={busyTaskId === selectedTask.id}
                    >
                      {busyTaskId === selectedTask.id ? "Saving..." : "Save"}
                    </button>
                  ) : (
                    <span className="rounded-full bg-slate-100 px-3 py-1.5 text-xs font-bold uppercase tracking-[0.18em] text-slate-500">Archived record</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
