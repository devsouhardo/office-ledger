export type VerifiedAuthUser = {
  id: string;
  email: string | null;
  user_metadata: Record<string, any>;
};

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
export async function getVerifiedAuthUser(supabase: any): Promise<VerifiedAuthUser | null> {
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;

  if (error || !claims?.sub) return null;

  return {
    id: claims.sub,
    email: claims.email ?? null,
    user_metadata: claims.user_metadata ?? {},
  };
}
