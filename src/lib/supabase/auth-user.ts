import { headers } from "next/headers";

export type VerifiedAuthUser = {
  id: string;
  email: string | null;
  user_metadata: Record<string, any>;
};

/**
 * Extracts the token from an `Authorization: Bearer <token>` header value.
 * Pure so tests/bearer-auth.test.mts can exercise it without a request scope.
 */
export function parseBearerHeader(value: string | null | undefined): string | null {
  if (!value) return null;
  if (!value.toLowerCase().startsWith("bearer ")) return null;
  const token = value.slice(7).trim();
  return token.length > 0 ? token : null;
}

/**
 * The bearer token on the current request, or null when there is none — or when
 * there is no request scope at all.
 *
 * `next/headers` is only available in Server Components, Route Handlers, and
 * Server Actions; the middleware calls `getVerifiedAuthUser` too, and calling
 * `headers()` there throws. The try/catch makes those contexts degrade to the
 * cookie-only path instead of exploding — which is also correct behaviour: the
 * middleware gates pages, and native clients never fetch pages.
 */
export async function getBearerToken(): Promise<string | null> {
  try {
    return parseBearerHeader((await headers()).get("authorization"));
  } catch {
    return null;
  }
}

/**
 * Resolves the signed-in user from the request cookies.
 *
 * `auth.getUser()` costs a network round trip to the Auth server on *every* call —
 * roughly 200ms with the project a continent away, paid by every route handler and
 * every page navigation. `auth.getClaims()` verifies the access token's signature
 * in-process against the project's JWKS (fetched once and cached for the life of the
 * process), so the same guarantee costs microseconds.
 *
 * If the project still signs tokens with a legacy symmetric (HS256) secret, getClaims
 * transparently falls back to a getUser() call, so this is safe either way — switch
 * the project to asymmetric JWT signing keys in the Supabase dashboard to actually
 * collect the saving.
 *
 * Expired sessions are still refreshed (getClaims reads the session first), so cookie
 * rotation in the middleware keeps working.
 *
 * Trade-off: a deleted or banned auth user keeps a valid access token until it expires
 * (1h by default) instead of being rejected on the next request. Their app_users and
 * memberships rows are gone, so the membership guards still deny them every feature
 * route — call auth.getUser() directly if a future flow needs instant revocation.
 */
export async function getVerifiedAuthUser(
  supabase: any,
  bearerToken?: string | null,
): Promise<VerifiedAuthUser | null> {
  // Cookie session first — unchanged for every existing web caller.
  let { data, error } = await supabase.auth.getClaims();

  // Native clients (the mobile app) have no cookie jar; they present the access
  // token directly. getClaims(token) verifies the signature against the same
  // JWKS with the same expiry check as the cookie path — a bearer is the same
  // token in a different envelope, not a weaker one. It also does not carry the
  // browser's ambient authority, so CSRF does not apply to this branch.
  if ((error || !data?.claims?.sub) && bearerToken) {
    ({ data, error } = await supabase.auth.getClaims(bearerToken));
  }

  const claims = data?.claims;

  if (error || !claims?.sub) return null;

  return {
    id: claims.sub,
    email: claims.email ?? null,
    user_metadata: claims.user_metadata ?? {},
  };
}
