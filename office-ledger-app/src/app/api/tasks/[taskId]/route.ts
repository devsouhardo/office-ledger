import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { requireActiveMembership } from "@/lib/membership-context";
import { Task } from "@/models/Task";
import { writeAuditLog } from "@/lib/audit-log";
import { safeErrorMessage } from "@/lib/format";

const taskPriorities = new Set(["low", "medium", "high", "urgent"]);
const taskStatuses = new Set(["backlog", "todo", "in_progress", "done", "blocked"]);

type TaskLike = {
  _id: unknown;
  title: string;
  description?: string | null;
  priority: string;
  status: string;
  deadline: string;
  assignedToName: string;
  assignedByName: string;
  assignedToMembershipId?: { toString(): string } | null;
  assignedByMembershipId?: { toString(): string } | null;
};

function serializeTask(record: TaskLike) {
  return {
    id: record._id?.toString(),
    title: record.title,
    description: record.description ?? "",
    priority: record.priority,
    status: record.status,
    deadline: record.deadline,
    assignedToName: record.assignedToName,
    assignedByName: record.assignedByName,
    assignedToMembershipId: record.assignedToMembershipId?.toString?.() ?? null,
    assignedByMembershipId: record.assignedByMembershipId?.toString?.() ?? null,
  };
}

type RouteContext = { params: Promise<{ taskId: string }> };

export async function PATCH(req: Request, context: RouteContext) {
  try {
    const auth = await requireActiveMembership();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    const { taskId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(taskId)) return NextResponse.json({ error: "Task id is invalid." }, { status: 400 });

    const payload = await req.json();
    const isManager = auth.context.role === "manager" || auth.context.isSuperadmin;
    const updates: Record<string, unknown> = {};

    if ("status" in payload) {
      const normalizedStatus = String(payload.status ?? "");
      if (!taskStatuses.has(normalizedStatus)) return NextResponse.json({ error: "Task status is invalid." }, { status: 400 });
      updates.status = normalizedStatus;
    }

    if (isManager) {
      if ("title" in payload) {
        const normalizedTitle = typeof payload.title === "string" ? payload.title.trim() : "";
        if (!normalizedTitle) return NextResponse.json({ error: "Task title is required." }, { status: 400 });
        updates.title = normalizedTitle;
      }
      if ("description" in payload) updates.description = typeof payload.description === "string" ? payload.description.trim() : "";
      if ("priority" in payload) {
        const normalizedPriority = String(payload.priority ?? "");
        if (!taskPriorities.has(normalizedPriority)) return NextResponse.json({ error: "Task priority is invalid." }, { status: 400 });
        updates.priority = normalizedPriority;
      }
      if ("deadline" in payload) {
        const normalizedDeadline = typeof payload.deadline === "string" ? payload.deadline.trim() : "";
        if (!normalizedDeadline) return NextResponse.json({ error: "Task deadline is required." }, { status: 400 });
        updates.deadline = normalizedDeadline;
      }
      if ("assignedToName" in payload) {
        updates.assignedToName = typeof payload.assignedToName === "string" && payload.assignedToName.trim() ? payload.assignedToName.trim() : "Workspace team";
      }
      if ("assignedToMembershipId" in payload) updates.assignedToMembershipId = payload.assignedToMembershipId || undefined;
    } else {
      const employeeOnlyKeys = Object.keys(payload).filter((key) => key !== "status");
      if (employeeOnlyKeys.length > 0) return NextResponse.json({ error: "Employees can only update their own task status." }, { status: 403 });
    }

    if (Object.keys(updates).length === 0) return NextResponse.json({ error: "No valid task updates were provided." }, { status: 400 });

    const query: Record<string, unknown> = { _id: taskId, locationId: auth.context.locationId, archivedAt: { $exists: false } };
    if (!isManager) {
      query.$or = [
        { assignedToMembershipId: auth.context.membershipId },
        { assignedToName: { $regex: new RegExp(auth.session.user.name ?? "", "i") } },
        { assignedToName: "Workspace team" },
      ];
    }

    const before = await Task.findOne(query).lean();
    const record = await Task.findOneAndUpdate(query, updates, { new: true });
    if (!record) return NextResponse.json({ error: "Task not found or you do not have access to it." }, { status: 404 });

    await writeAuditLog({
      organizationId: auth.context.organizationId,
      locationId: auth.context.locationId,
      actorMembershipId: auth.context.membershipId,
      actorUserId: auth.session.user.id,
      action: "task.updated",
      targetType: "Task",
      targetId: record._id,
      before,
      after: serializeTask(record),
    });

    return NextResponse.json({ task: serializeTask(record) });
  } catch (error: unknown) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to update task.") }, { status: 500 });
  }
}

export async function DELETE(_req: Request, context: RouteContext) {
  try {
    const auth = await requireActiveMembership();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
    if (auth.context.role !== "manager" && !auth.context.isSuperadmin) return NextResponse.json({ error: "Only managers can archive tasks." }, { status: 403 });

    const { taskId } = await context.params;
    if (!mongoose.Types.ObjectId.isValid(taskId)) return NextResponse.json({ error: "Task id is invalid." }, { status: 400 });

    const record = await Task.findOneAndUpdate(
      { _id: taskId, locationId: auth.context.locationId, archivedAt: { $exists: false } },
      { archivedAt: new Date(), archivedByMembershipId: auth.context.membershipId },
      { new: true },
    );
    if (!record) return NextResponse.json({ error: "Task not found." }, { status: 404 });

    await writeAuditLog({
      organizationId: auth.context.organizationId,
      locationId: auth.context.locationId,
      actorMembershipId: auth.context.membershipId,
      actorUserId: auth.session.user.id,
      action: "task.archived",
      targetType: "Task",
      targetId: record._id,
      after: serializeTask(record),
    });

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to archive task.") }, { status: 500 });
  }
}
