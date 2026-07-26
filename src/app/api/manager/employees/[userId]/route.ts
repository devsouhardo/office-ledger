import { handleEmployeeProfile } from "@/server/services/supabase-domain";
export async function GET(_req: Request, context: { params: Promise<{ userId: string }> }) {
  const { userId } = await context.params;
  return handleEmployeeProfile(userId);
}
