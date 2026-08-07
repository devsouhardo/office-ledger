import { isIP } from "node:net";
import type { NextRequest } from "next/server";

export type IpKind = "public" | "private" | "loopback" | "reserved" | "invalid" | "missing";

export type IpCandidate = {
  header: string;
  ip: string;
  kind: IpKind;
  usable: boolean;
};

export type ResolvedRequestIp = {
  ip: string | null;
  source: string | null;
  kind: IpKind;
  usable: boolean;
  candidates: IpCandidate[];
  message: string;
};

// Collected only so the owner's office-network diagnostics panel can show what
// arrived. Never used to pick the client IP — see resolveRequestIp.
const IP_HEADERS = [
  "x-vercel-forwarded-for",
  "x-forwarded-for",
  "cf-connecting-ip",
  "true-client-ip",
  "x-client-ip",
  "x-real-ip",
  "forwarded",
] as const;

// How many reverse proxies of ours sit in front of the app. Each one appends the
// address it saw to X-Forwarded-For, so with N trusted hops the client is the Nth
// entry from the right; everything further left was supplied by the client.
// Default 1 = a single ingress (the Dokploy/Traefik target). Set to 2 if you put
// something like Cloudflare in front of it.
function trustedProxyHops() {
  const configured = Number(process.env.TRUSTED_PROXY_HOPS);
  return Number.isInteger(configured) && configured > 0 ? configured : 1;
}

function cleanIpToken(value: string) {
  let token = value.trim();
  if (!token) return "";

  if (token.toLowerCase().startsWith("for=")) token = token.slice(4).trim();
  token = token.replace(/^"|"$/g, "");

  if (token.startsWith("[")) {
    const end = token.indexOf("]");
    if (end > 0) token = token.slice(1, end);
  }

  const zoneIndex = token.indexOf("%");
  if (zoneIndex > -1) token = token.slice(0, zoneIndex);

  if (token.startsWith("::ffff:")) {
    const mapped = token.slice(7);
    if (isIP(mapped) === 4) return mapped;
  }

  const singleColon = token.indexOf(":") === token.lastIndexOf(":") ? token.indexOf(":") : -1;
  if (singleColon > -1) {
    const maybeIp = token.slice(0, singleColon);
    if (isIP(maybeIp) === 4) return maybeIp;
  }

  if (token.includes(":")) return token.toLowerCase();

  return token;
}

function forwardedHeaderIps(value: string) {
  const ips: string[] = [];
  for (const part of value.split(",")) {
    for (const segment of part.split(";")) {
      const trimmed = segment.trim();
      if (trimmed.toLowerCase().startsWith("for=")) {
        const ip = cleanIpToken(trimmed);
        if (ip) ips.push(ip);
      }
    }
  }
  return ips;
}

function headerIps(header: string, value: string) {
  if (header === "forwarded") return forwardedHeaderIps(value);
  return value.split(",").map(cleanIpToken).filter(Boolean);
}

function ipv4Parts(ip: string) {
  const parts = ip.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255))
    return null;
  return parts;
}

export function classifyIp(ip: string | null | undefined): IpKind {
  if (!ip) return "missing";
  const cleaned = cleanIpToken(ip);
  const version = isIP(cleaned);
  if (!version) return "invalid";

  if (version === 4) {
    const parts = ipv4Parts(cleaned);
    if (!parts) return "invalid";
    const [a, b] = parts;

    if (a === 127) return "loopback";
    if (a === 10) return "private";
    if (a === 172 && b >= 16 && b <= 31) return "private";
    if (a === 192 && b === 168) return "private";
    if (a === 169 && b === 254) return "private";
    if (a === 100 && b >= 64 && b <= 127) return "private";

    if (a === 0) return "reserved";
    if (a === 192 && b === 0 && (parts[2] === 0 || parts[2] === 2)) return "reserved";
    if (a === 198 && (b === 18 || b === 19)) return "reserved";
    if (a === 198 && b === 51 && parts[2] === 100) return "reserved";
    if (a === 203 && b === 0 && parts[2] === 113) return "reserved";
    if (a >= 224) return "reserved";

    return "public";
  }

  const normalized = cleaned.toLowerCase();
  if (normalized === "::1") return "loopback";
  if (normalized === "::") return "reserved";
  if (normalized.startsWith("fc") || normalized.startsWith("fd")) return "private";
  if (/^fe[89ab]/.test(normalized)) return "private";
  if (normalized.startsWith("ff")) return "reserved";
  if (normalized.startsWith("2001:db8")) return "reserved";

  return "public";
}

export function isUsablePublicIp(ip: string | null | undefined) {
  return classifyIp(ip) === "public";
}

export function maskIp(ip: string | null | undefined) {
  if (!ip) return null;
  const cleaned = cleanIpToken(ip);
  if (isIP(cleaned) === 4) {
    const parts = cleaned.split(".");
    return `${parts[0]}.${parts[1]}.${parts[2]}.xxx`;
  }
  if (isIP(cleaned) === 6) {
    const parts = cleaned.split(":").filter(Boolean);
    if (parts.length <= 2) return `${parts[0] ?? "xxxx"}:xxxx`;
    return `${parts.slice(0, 2).join(":")}:xxxx`;
  }
  return cleaned;
}

export function ipToSingleHostCidr(ip: string) {
  const cleaned = cleanIpToken(ip);
  const version = isIP(cleaned);
  if (version === 4) return `${cleaned}/32`;
  if (version === 6) return `${cleaned}/128`;
  return null;
}

/**
 * The client address that a forged header cannot change.
 *
 * This value decides the office-network geofence, so it is taken from exactly one
 * source that our own infrastructure writes:
 *
 * - Vercel stamps `x-vercel-forwarded-for` at the edge, after discarding any copy
 *   the client sent, so its first entry is the real peer.
 * - Self-hosted (Dokploy/Traefik), the rightmost entries of `x-forwarded-for` are
 *   appended by our own proxies; `TRUSTED_PROXY_HOPS` says how many.
 *
 * Everything else a client can set — `cf-connecting-ip`, `true-client-ip`,
 * `x-client-ip`, `x-real-ip`, `forwarded`, and the left-hand part of
 * `x-forwarded-for` — is attacker input on at least one of those targets and is
 * never selected. A chain shorter than the configured hop count fails closed
 * rather than falling back to a forgeable entry.
 */
function trustedClientIp(req: NextRequest): { ip: string | null; source: string | null } {
  // Only Vercel's own edge is allowed to vouch for this header, and only when
  // we are actually running there (Vercel sets VERCEL=1 in every deployment).
  // Production is self-hosted behind Traefik, which does NOT strip inbound
  // x-vercel-forwarded-for — trusting it unconditionally let any client name
  // its own IP and walk through the office-network check-in gate.
  const vercel = process.env.VERCEL ? req.headers.get("x-vercel-forwarded-for") : null;
  if (vercel) {
    const chain = headerIps("x-vercel-forwarded-for", vercel);
    return { ip: chain[0] ?? null, source: "x-vercel-forwarded-for" };
  }

  const forwarded = req.headers.get("x-forwarded-for");
  if (!forwarded) return { ip: null, source: null };

  const chain = headerIps("x-forwarded-for", forwarded);
  const hops = trustedProxyHops();
  if (chain.length < hops) return { ip: null, source: "x-forwarded-for" };
  return { ip: chain[chain.length - hops] ?? null, source: "x-forwarded-for" };
}

export function resolveRequestIp(req: NextRequest): ResolvedRequestIp {
  const candidates: IpCandidate[] = [];

  for (const header of IP_HEADERS) {
    const value = req.headers.get(header);
    if (!value) continue;
    for (const ip of headerIps(header, value)) {
      const kind = classifyIp(ip);
      candidates.push({ header, ip, kind, usable: kind === "public" });
    }
  }

  const { ip, source } = trustedClientIp(req);
  if (!ip) {
    return {
      ip: null,
      source,
      kind: "missing",
      usable: false,
      candidates,
      message: source
        ? "The forwarded-for chain is shorter than this deployment's trusted proxy count. Check TRUSTED_PROXY_HOPS."
        : "No forwarded client IP was detected.",
    };
  }

  const kind = classifyIp(ip);
  return {
    ip,
    source,
    kind,
    usable: kind === "public",
    candidates,
    message:
      kind === "public"
        ? "Public client IP detected."
        : "Only a local, private, proxy, or reserved IP was detected.",
  };
}

export function noStoreHeaders(extra?: HeadersInit) {
  return {
    "Cache-Control": "no-store, no-cache, max-age=0, must-revalidate",
    Pragma: "no-cache",
    Expires: "0",
    Vary: "Cookie, Authorization, X-Forwarded-For, X-Vercel-Forwarded-For, CF-Connecting-IP",
    ...(extra ?? {}),
  };
}
