import { handleMembershipAction } from "@/server/services/supabase-domain";
export async function PATCH(req: Request, context: { params: Promise<{ managerId: string }> }) {
  const { managerId } = await context.params;
  return handleMembershipAction(req, managerId);
}
