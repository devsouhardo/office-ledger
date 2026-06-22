import { type NextRequest } from "next/server"
import { handleSuperadminOrganizationDetail } from "@/server/services/superadmin"

export async function GET(req: NextRequest, context: { params: Promise<{ organizationId: string }> }) {
  const { organizationId } = await context.params
  return handleSuperadminOrganizationDetail(req, organizationId)
}
