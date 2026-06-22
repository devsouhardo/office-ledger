import { type NextRequest } from "next/server"
import { handleSuperadminAudit } from "@/server/services/superadmin"

export async function GET(req: NextRequest) {
  return handleSuperadminAudit(req)
}
