import { handleTaskById } from "@/server/services/supabase-domain";
export async function PATCH(req: Request, context: { params: Promise<{ taskId: string }> }) {
  const { taskId } = await context.params;
  return handleTaskById(req, taskId);
}
export async function DELETE(req: Request, context: { params: Promise<{ taskId: string }> }) {
  const { taskId } = await context.params;
  return handleTaskById(req, taskId);
}
