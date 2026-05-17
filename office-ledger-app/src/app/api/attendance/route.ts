import { type NextRequest } from "next/server"
import { handleAttendance } from "@/server/services/supabase-domain"
export async function GET(req: NextRequest) { return handleAttendance(req) }
export async function POST(req: NextRequest) { return handleAttendance(req) }
export async function PATCH(req: NextRequest) { return handleAttendance(req) }
