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
