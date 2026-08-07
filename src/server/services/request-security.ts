type RequestHeaders = {
  headers: Pick<Headers, "get">;
  url: string;
};

export type RequestSecurityFailure = {
  ok: false;
  status: 403 | 415 | 500;
  error: string;
};

export type RequestSecurityResult = { ok: true } | RequestSecurityFailure;

function urlOrigin(value: string | null | undefined) {
  if (!value || value === "null") return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

/**
 * Validates browser-only JSON endpoints that can mutate authentication cookies.
 *
 * Fetch Metadata rejects cross-site and same-site sibling origins when the browser
 * supplies it. Origin (or Referer for older clients) is still required and compared
 * with the configured public site, so requests without Fetch Metadata do not get a
 * compatibility bypass.
 */
export function validateSameOriginJsonRequest(
  request: RequestHeaders,
  configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL,
): RequestSecurityResult {
  const mediaType = request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  if (mediaType !== "application/json") {
    return { ok: false, status: 415, error: "Content-Type must be application/json." };
  }

  const configuredOrigin = urlOrigin(configuredSiteUrl);
  if (!configuredOrigin) {
    return { ok: false, status: 500, error: "Site URL is not configured." };
  }

  const fetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (fetchSite && fetchSite !== "same-origin") {
    return { ok: false, status: 403, error: "Cross-site requests are not allowed." };
  }

  const suppliedOrigin = request.headers.get("origin");
  const sourceOrigin = suppliedOrigin
    ? urlOrigin(suppliedOrigin)
    : urlOrigin(request.headers.get("referer"));
  if (!sourceOrigin || sourceOrigin !== configuredOrigin) {
    return { ok: false, status: 403, error: "Cross-site requests are not allowed." };
  }

  return { ok: true };
}

/**
 * CSRF gate for state-changing endpoints that serve BOTH the web app and
 * native clients.
 *
 * Two transports, two rules:
 *
 * - A request carrying `Authorization: Bearer` gets a pass on the origin
 *   check. CSRF is an ambient-authority attack — the browser attaching
 *   cookies to a request the victim never meant to send. A bearer token has
 *   no ambient path: cross-origin JavaScript cannot attach the header without
 *   a CORS preflight, and this app serves no CORS headers, so the preflight
 *   fails. (The token itself is still fully verified by the auth guard; this
 *   function gates the *transport*, not the identity.)
 * - A cookie-authenticated request (no bearer) is exactly the browser case,
 *   and must pass the same-origin JSON check like any other browser mutation.
 *
 * Native clients send no Origin header at all, which is why the plain
 * same-origin check cannot simply be bolted onto shared endpoints — it would
 * 403 every mobile request.
 */
export function validateAuthenticatedMutation(
  request: RequestHeaders,
  configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL,
): RequestSecurityResult {
  if (request.headers.get("authorization")?.toLowerCase().startsWith("bearer ")) {
    return { ok: true };
  }
  return validateSameOriginJsonRequest(request, configuredSiteUrl);
}
