import { handleLeaveRequestAction } from "@/server/services/supabase-domain";
export async function PATCH(req: Request, context: { params: Promise<{ requestId: string }> }) {
  const { requestId } = await context.params;
  return handleLeaveRequestAction(req, requestId);
}
