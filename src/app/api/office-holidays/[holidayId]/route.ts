import { handleHolidayById } from "@/server/services/supabase-domain";
export async function PATCH(req: Request, context: { params: Promise<{ holidayId: string }> }) {
  const { holidayId } = await context.params;
  return handleHolidayById(req, holidayId);
}
export async function DELETE(req: Request, context: { params: Promise<{ holidayId: string }> }) {
  const { holidayId } = await context.params;
  return handleHolidayById(req, holidayId);
}
