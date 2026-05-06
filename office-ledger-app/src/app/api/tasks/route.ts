import { NextResponse } from "next/server";
import { requireActiveMembership, requireManager } from "@/lib/membership-context";
import { Task } from "@/models/Task";
import { writeAuditLog } from "@/lib/audit-log";
import { notifyActiveWorkspaceMembers } from "@/lib/notifications";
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
  archivedAt?: Date | string | null;
  archivedByMembershipId?: { toString(): string } | null;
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
    archivedAt: record.archivedAt ? new Date(record.archivedAt).toISOString() : null,
    archivedByMembershipId: record.archivedByMembershipId?.toString?.() ?? null,
  };
}

export async function GET(req: Request) {
  try {
    const auth = await requireActiveMembership();
    if (!auth.ok) return NextResponse.json({ tasks: [] }, { status: auth.status });

    const { searchParams } = new URL(req.url);
    const archiveStatus = searchParams.get("status") === "archived" ? "archived" : "active";
    const isManager = auth.context.role === "manager" || auth.context.isSuperadmin;

    if (archiveStatus === "archived" && !isManager) {
      return NextResponse.json({ error: "Only managers can view archived tasks." }, { status: 403 });
    }

    const query: Record<string, unknown> = {
      locationId: auth.context.locationId,
      ...(archiveStatus === "archived" ? { archivedAt: { $exists: true } } : { archivedAt: { $exists: false } }),
    };

    if (!isManager) {
      query.$or = [
        { assignedToMembershipId: auth.context.membershipId },
        { assignedToName: { $regex: new RegExp(auth.session.user.name ?? "", "i") } },
        { assignedToName: "Workspace team" },
      ];
    }

    const records = await Task.find(query).sort(archiveStatus === "archived" ? { archivedAt: -1, createdAt: -1 } : { deadline: 1, createdAt: -1 }).limit(500);
    return NextResponse.json({ tasks: records.map(serializeTask) });
  } catch (error: unknown) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to load tasks.") }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireManager();
    if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });

    const { title, description, priority, status, deadline, assignedToName, assignedToMembershipId } = await req.json();
    const normalizedTitle = typeof title === "string" ? title.trim() : "";
    const normalizedDescription = typeof description === "string" ? description.trim() : "";
    const normalizedPriority = String(priority ?? "medium");
    const normalizedStatus = String(status ?? "backlog");
    const normalizedDeadline = typeof deadline === "string" ? deadline.trim() : "";
    const normalizedAssignedToName = typeof assignedToName === "string" && assignedToName.trim() ? assignedToName.trim() : "Workspace team";
    const normalizedAssignedToMembershipId = typeof assignedToMembershipId === "string" && assignedToMembershipId.trim() ? assignedToMembershipId.trim() : undefined;

    if (!normalizedTitle || !normalizedDeadline) return NextResponse.json({ error: "Task title and deadline are required." }, { status: 400 });
    if (!taskPriorities.has(normalizedPriority) || !taskStatuses.has(normalizedStatus)) return NextResponse.json({ error: "Task priority or status is invalid." }, { status: 400 });

    const record = await Task.create({
      locationId: auth.context.locationId,
      title: normalizedTitle,
      description: normalizedDescription || undefined,
      priority: normalizedPriority,
      status: normalizedStatus,
      deadline: normalizedDeadline,
      assignedToName: normalizedAssignedToName,
      assignedByName: auth.session.user.name ?? "Manager",
      assignedToMembershipId: normalizedAssignedToMembershipId,
      assignedByMembershipId: auth.context.membershipId,
    });

    await writeAuditLog({
      organizationId: auth.context.organizationId,
      locationId: auth.context.locationId,
      actorMembershipId: auth.context.membershipId,
      actorUserId: auth.session.user.id,
      action: "task.created",
      targetType: "Task",
      targetId: record._id,
      after: serializeTask(record),
    });

    if (normalizedAssignedToMembershipId) {
      await notifyActiveWorkspaceMembers({
        organizationId: auth.context.organizationId,
        locationId: auth.context.locationId,
        excludeMembershipIds: [auth.context.membershipId],
        sourceType: "task",
        sourceId: record._id,
        title: "New task assigned",
        message: `${auth.session.user.name ?? "A manager"} created a task: ${normalizedTitle}`,
        href: "/taskboard",
      });
    }

    return NextResponse.json({ task: serializeTask(record) }, { status: 201 });
  } catch (error: unknown) {
    return NextResponse.json({ error: safeErrorMessage(error, "Failed to create task.") }, { status: 500 });
  }
}
