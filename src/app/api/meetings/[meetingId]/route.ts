import { handleMeetingById } from "@/server/services/supabase-domain";
export async function PATCH(req: Request, context: { params: Promise<{ meetingId: string }> }) {
  const { meetingId } = await context.params;
  return handleMeetingById(req, meetingId);
}
export async function DELETE(req: Request, context: { params: Promise<{ meetingId: string }> }) {
  const { meetingId } = await context.params;
  return handleMeetingById(req, meetingId);
}
