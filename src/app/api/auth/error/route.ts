import { NextResponse, type NextRequest } from "next/server"

export async function GET(request: NextRequest) {
  const url = new URL(request.url)
  const error = url.searchParams.get("error") ?? "Authentication failed."
  return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(error)}`, request.url))
}
