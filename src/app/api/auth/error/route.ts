import { type NextRequest, NextResponse } from "next/server";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const error = url.searchParams.get("error") ?? "Authentication failed.";
  // Relative Location: `request.url` is the container's localhost origin behind the proxy.
  return new NextResponse(null, {
    status: 307,
    headers: { location: `/login?error=${encodeURIComponent(error)}` },
  });
}
