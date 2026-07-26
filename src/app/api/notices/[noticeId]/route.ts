import { handleNoticeById } from "@/server/services/supabase-domain";
export async function PATCH(req: Request, context: { params: Promise<{ noticeId: string }> }) {
  const { noticeId } = await context.params;
  return handleNoticeById(req, noticeId);
}
export async function DELETE(req: Request, context: { params: Promise<{ noticeId: string }> }) {
  const { noticeId } = await context.params;
  return handleNoticeById(req, noticeId);
}
