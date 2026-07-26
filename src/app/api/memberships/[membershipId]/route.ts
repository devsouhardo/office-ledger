import { handleMembershipAction } from "@/server/services/supabase-domain";
export async function PATCH(req: Request, context: { params: Promise<{ membershipId: string }> }) {
  const { membershipId } = await context.params;
  return handleMembershipAction(req, membershipId);
}
