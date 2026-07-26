import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { getVerifiedAuthUser } from "./auth-user";
import type { Database } from "./database.types";
import { getSupabaseServerEnv } from "./env";

export async function updateSupabaseSession(request: NextRequest) {
  const { url, anonKey } = getSupabaseServerEnv();
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  // Verified locally against the project JWKS — expired sessions are still refreshed,
  // so `setAll` above keeps rotating the cookies onto `response`.
  const user = await getVerifiedAuthUser(supabase);

  return { response, supabase, user };
}
