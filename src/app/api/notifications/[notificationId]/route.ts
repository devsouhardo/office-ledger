import { handleNotificationById } from "@/server/services/supabase-domain";
export async function PATCH(
  req: Request,
  context: { params: Promise<{ notificationId: string }> },
) {
  const { notificationId } = await context.params;
  return handleNotificationById(req, notificationId);
}
