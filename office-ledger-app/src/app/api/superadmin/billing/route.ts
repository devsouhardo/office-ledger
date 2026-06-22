import { type NextRequest } from "next/server"
import { handleSuperadminBilling } from "@/server/services/superadmin"

export async function GET(req: NextRequest) {
  return handleSuperadminBilling(req)
}
