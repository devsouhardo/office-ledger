import { isIP } from "node:net";
import { type NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  classifyIp,
  ipToSingleHostCidr,
  isUsablePublicIp,
  maskIp,
  noStoreHeaders,
  resolveRequestIp,
} from "@/server/services/request-ip";
import { clearUserRecordsCache } from "@/server/services/user-records";

type AnyRecord = Record<string, any>;

type DomainContext = {
  authUser?: { id: string; email?: string | null; user_metadata?: AnyRecord | null };
  appUser: AnyRecord | null;
  membership: AnyRecord | null;
  organization: AnyRecord | null;
  location: AnyRecord | null;
  isManager: boolean;
  isOwner: boolean;
  isSuperadmin: boolean;
  role: "employee" | "manager" | "superadmin" | "onboarding";
};

function db() {
  return createSupabaseAdminClient() as any;
}

function normalizedText(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  );
}

function jsonError(message: string, status = 400, code?: string) {
  return NextResponse.json({ error: message, code }, { status, headers: noStoreHeaders() });
}

async function audit(
  context: DomainContext,
  input: {
    action: string;
    targetType: string;
    targetId?: string | null;
    note?: string | null;
    before?: any;
    after?: any;
  },
) {
  const organizationId = context.membership?.organization_id ?? context.organization?.id ?? null;
  const locationId = context.membership?.location_id ?? context.location?.id ?? null;
  if (!organizationId && !context.appUser?.id) return;

  await db()
    .from("audit_logs")
    .insert({
      organization_id: organizationId,
      location_id: locationId,
      actor_membership_id: context.membership?.id ?? null,
      actor_user_id: context.appUser?.id ?? null,
      action: input.action,
      target_type: input.targetType,
      target_id: isUuid(input.targetId) ? input.targetId : null,
      before_payload: input.before ?? null,
      after_payload: input.after ?? null,
      reason: normalizedText(input.note) || null,
    });
}

export type OfficeNetworkStatus = {
  isConfigured: boolean;
  hasActiveOfficeNetwork: boolean;
  officeNetworkCheckinEnabled: boolean;
  isOnApprovedOfficeNetwork: boolean;
  officeCheckInAvailable: boolean;
  remoteCheckInAvailable: boolean;
  remoteWorkAllowed: boolean;
  remoteReasonRequired: boolean;
  remoteApprovalRequired: boolean;
  remoteDaysPerWeek: number;
  currentIpMasked: string | null;
  matchedNetworkLabel: string | null;
  matchedNetworkId: string | null;
  message: string;
};

type OwnerDiagnostics = {
  usedIp: string | null;
  usedIpMasked: string | null;
  sourceHeader: string | null;
  ipKind: string;
  usable: boolean;
  message: string;
  candidates: Array<{
    header: string;
    ip: string;
    ipMasked: string | null;
    kind: string;
    usable: boolean;
  }>;
};

export type OwnerOfficeNetworkStatus = OfficeNetworkStatus & {
  diagnostics: OwnerDiagnostics;
};

function canManageOfficeNetworks(context: DomainContext) {
  return Boolean(context.isOwner || context.isSuperadmin);
}

function locationId(context: DomainContext) {
  return context.membership?.location_id ?? context.location?.id ?? null;
}

function organizationId(context: DomainContext) {
  return context.membership?.organization_id ?? context.organization?.id ?? null;
}

function officeNetworkProtectionEnabled(context: DomainContext) {
  return Boolean(context.location?.office_network_checkin_enabled);
}

function normalizeCidrInput(value: string) {
  const raw = normalizedText(value);
  if (!raw) return "";
  if (raw.includes("/")) return raw;
  const version = isIP(raw);
  if (version === 4) return `${raw}/32`;
  if (version === 6) return `${raw}/128`;
  return raw;
}

// Postgres's `cidr` column type rejects any address with host bits set (e.g.
// 103.25.47.10/24 — the last octet isn't zero for a /24). Zero those bits out so a
// manually entered address always lands on its network address before it hits the DB.
function maskIpv4ToNetwork(ip: string, prefix: number) {
  if (prefix >= 32) return ip;
  const parts = ip.split(".").map(Number);
  const hostBits = 32 - prefix;
  const mask = (0xff << hostBits) & 0xff;
  parts[3] = parts[3] & mask;
  return parts.join(".");
}

function maskIpv6ToNetwork(ip: string, prefix: number) {
  if (prefix >= 128 || ip.endsWith("::")) return ip;
  const hostBits = 128 - prefix;
  const mask = (0xffff << hostBits) & 0xffff;
  const parts = ip.split(":");
  const lastIndex = parts.length - 1;
  const lastValue = Number.parseInt(parts[lastIndex], 16) || 0;
  parts[lastIndex] = (lastValue & mask).toString(16);
  return parts.join(":");
}

function validateManualNetworkInput(value: string) {
  const normalized = normalizeCidrInput(value);
  const [ipPart, prefixPart] = normalized.split("/");
  const version = isIP(ipPart);
  const prefix = Number(prefixPart);

  if (!version || !Number.isInteger(prefix)) {
    return { ok: false as const, error: "Enter a valid public IP address or CIDR range." };
  }

  if (!isUsablePublicIp(ipPart)) {
    return {
      ok: false as const,
      error:
        "Only public office internet IPs can be added. Local, private, proxy, or reserved IPs are blocked.",
    };
  }

  if (version === 4 && (prefix < 24 || prefix > 32)) {
    return {
      ok: false as const,
      error:
        "IPv4 ranges must be between /24 and /32. Most offices should use a single IP like 103.25.47.10/32.",
    };
  }

  if (version === 6 && (prefix < 120 || prefix > 128)) {
    return {
      ok: false as const,
      error:
        "IPv6 ranges must be between /120 and /128. Most offices should use a single IP with /128.",
    };
  }

  const maskedIp =
    version === 4 ? maskIpv4ToNetwork(ipPart, prefix) : maskIpv6ToNetwork(ipPart, prefix);
  return { ok: true as const, network: `${maskedIp}/${prefix}` };
}

function serializeCandidate(candidate: {
  header: string;
  ip: string;
  kind: string;
  usable: boolean;
}) {
  return {
    header: candidate.header,
    ip: candidate.ip,
    ipMasked: maskIp(candidate.ip),
    kind: candidate.kind,
    usable: candidate.usable,
  };
}

function serializeOfficeNetwork(row: AnyRecord) {
  const network = String(row.network_cidr ?? "");
  const ipPart = network.split("/")[0];
  return {
    id: row.id,
    organizationId: row.organization_id,
    locationId: row.location_id,
    label: row.label,
    networkCidr: network,
    networkMasked: network ? `${maskIp(ipPart) ?? ipPart}/${network.split("/")[1] ?? ""}` : "",
    source: row.source,
    status: row.status,
    note: row.note ?? "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastVerifiedAt: row.last_verified_at,
    lastVerifiedIp: row.last_verified_ip,
    lastVerifiedIpMasked: maskIp(row.last_verified_ip),
  };
}

export async function listOfficeNetworks(context: DomainContext) {
  const locId = locationId(context);
  if (!locId) return [];
  const { data, error } = await db()
    .from("location_allowed_networks")
    .select("*")
    .eq("location_id", locId)
    .neq("status", "deleted")
    .order("created_at", { ascending: true });

  if (error) throw new Error(error.message);
  return (data ?? []).map(serializeOfficeNetwork);
}

export async function countActiveOfficeNetworks(context: DomainContext) {
  const locId = locationId(context);
  if (!locId) return 0;
  const { count, error } = await db()
    .from("location_allowed_networks")
    .select("id", { count: "exact", head: true })
    .eq("location_id", locId)
    .eq("status", "active");

  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function getOfficeNetworkStatus(
  context: DomainContext,
  req: NextRequest,
  includeOwnerDiagnostics = false,
): Promise<OwnerOfficeNetworkStatus> {
  const locId = locationId(context);
  const resolved = resolveRequestIp(req);
  const activeCount = await countActiveOfficeNetworks(context);
  const protectionEnabled = officeNetworkProtectionEnabled(context);
  const remoteWorkAllowed = Boolean(context.location?.remote_work_allowed);
  const remoteReasonRequired = Boolean(context.location?.require_remote_reason);
  const remoteApprovalRequired = context.location?.require_remote_approval !== false;
  const remoteDaysPerWeek = Number(context.location?.remote_days_per_week ?? 0);

  let matchedNetworkId: string | null = null;
  let matchedNetworkLabel: string | null = null;
  let isMatched = false;

  if (locId && resolved.ip && resolved.usable && activeCount > 0) {
    const { data, error } = await db().rpc("match_location_allowed_network", {
      p_location_id: locId,
      p_client_ip: resolved.ip,
    });

    if (error) throw new Error(error.message);
    const match = Array.isArray(data) ? data[0] : null;
    isMatched = Boolean(match?.allowed);
    matchedNetworkId = match?.network_id ?? null;
    matchedNetworkLabel = match?.network_label ?? null;
  }

  const hasActiveOfficeNetwork = activeCount > 0;
  const officeCheckInAvailable = protectionEnabled ? hasActiveOfficeNetwork && isMatched : true;
  const remoteCheckInAvailable = remoteWorkAllowed;
  const currentIpMasked = maskIp(resolved.ip);

  let message =
    "Office network protection is turned off. Office check-in is currently allowed from any internet connection.";
  if (protectionEnabled && !hasActiveOfficeNetwork)
    message =
      "Office network protection is enabled, but no active approved network exists. Add an office network or turn protection off.";
  else if (protectionEnabled && !resolved.usable) message = resolved.message;
  else if (protectionEnabled && officeCheckInAvailable)
    message = `This connection matches ${matchedNetworkLabel ?? "an approved office network"}.`;
  else if (protectionEnabled && remoteCheckInAvailable)
    message = "This connection is not approved for office check-in. Remote check-in is available.";
  else if (protectionEnabled)
    message =
      "This connection is not approved for office check-in, and remote check-in is disabled.";

  const diagnostics = {
    usedIp: includeOwnerDiagnostics ? resolved.ip : null,
    usedIpMasked: currentIpMasked,
    sourceHeader: includeOwnerDiagnostics ? resolved.source : null,
    ipKind: resolved.kind,
    usable: resolved.usable,
    message: resolved.message,
    candidates: includeOwnerDiagnostics ? resolved.candidates.map(serializeCandidate) : [],
  };

  return {
    isConfigured: hasActiveOfficeNetwork,
    hasActiveOfficeNetwork,
    officeNetworkCheckinEnabled: protectionEnabled,
    isOnApprovedOfficeNetwork: isMatched,
    officeCheckInAvailable,
    remoteCheckInAvailable,
    remoteWorkAllowed,
    remoteReasonRequired,
    remoteApprovalRequired,
    remoteDaysPerWeek,
    currentIpMasked,
    matchedNetworkLabel,
    matchedNetworkId,
    message,
    diagnostics,
  };
}

export async function ensureOfficeNetworkForCheckIn(context: DomainContext, req: NextRequest) {
  const status = await getOfficeNetworkStatus(context, req, false);
  if (!status.officeNetworkCheckinEnabled) return { ok: true as const, status };
  if (status.officeCheckInAvailable) return { ok: true as const, status };

  await logCheckInAttempt(context, req, "office", false, "OFFICE_NETWORK_REQUIRED", status.message);
  return { ok: false as const, status };
}

export async function logCheckInAttempt(
  context: DomainContext,
  req: NextRequest,
  attemptedMode: "office" | "remote",
  allowed: boolean,
  reasonCode: string,
  reasonMessage: string,
) {
  const resolved = resolveRequestIp(req);
  const orgId = organizationId(context);
  const locId = locationId(context);
  const membershipId = context.membership?.id;

  if (!orgId || !locId || !membershipId) return;

  await db()
    .from("attendance_checkin_attempts")
    .insert({
      organization_id: orgId,
      location_id: locId,
      membership_id: membershipId,
      attempted_mode: attemptedMode,
      client_ip: resolved.usable ? resolved.ip : null,
      client_ip_masked: maskIp(resolved.ip),
      allowed,
      reason_code: reasonCode,
      reason_message: reasonMessage,
      user_agent: req.headers.get("user-agent"),
    });
}

export async function createOfficeNetwork(
  context: DomainContext,
  req: NextRequest,
  body: AnyRecord,
) {
  if (!canManageOfficeNetworks(context))
    return jsonError("Only the organization owner can manage office networks.", 403);

  const locId = locationId(context);
  const orgId = organizationId(context);
  if (!locId || !orgId) return jsonError("Active workspace location is required.", 400);

  const label = normalizedText(body.label) || "Office network";
  const mode = normalizedText(body.mode || body.source || "current_ip");
  let networkCidr = "";
  let detectedIp: string | null = null;

  if (mode === "current_ip") {
    const resolved = resolveRequestIp(req);
    if (!resolved.ip || !resolved.usable) {
      return jsonError(
        "The backend cannot see a public office IP for this request. Connect to the physical office WiFi and try again; if that does not help, the deployment's TRUSTED_PROXY_HOPS may not match the reverse proxies in front of the app.",
        400,
      );
    }
    const cidr = ipToSingleHostCidr(resolved.ip);
    if (!cidr) return jsonError("Could not convert the detected IP into an office network.", 400);
    networkCidr = cidr;
    detectedIp = resolved.ip;
  } else if (mode === "manual") {
    const validation = validateManualNetworkInput(
      normalizedText(body.networkCidr ?? body.network_cidr),
    );
    if (!validation.ok) return jsonError(validation.error, 400);
    networkCidr = validation.network;
  } else {
    return jsonError("Choose current IP or manual network mode.", 400);
  }

  // Reject a duplicate CIDR even when the existing row is disabled (the unique index only
  // covers active rows) — otherwise re-enabling the old row later collides with the new one.
  const { data: duplicateRows } = await db()
    .from("location_allowed_networks")
    .select("id,status")
    .eq("location_id", locId)
    .eq("network_cidr", networkCidr)
    .neq("status", "deleted")
    .limit(1);
  if (duplicateRows && duplicateRows.length > 0) {
    return jsonError(
      duplicateRows[0].status === "disabled"
        ? "This office network already exists but is disabled. Re-enable it instead of adding a duplicate."
        : "This office network is already active.",
      409,
    );
  }

  const payload = {
    organization_id: orgId,
    location_id: locId,
    label,
    network_cidr: networkCidr,
    source: mode,
    status: "active",
    created_by_membership_id: context.membership?.id ?? null,
    last_verified_at: detectedIp ? new Date().toISOString() : null,
    last_verified_ip: detectedIp,
    note: normalizedText(body.note) || null,
  };

  const { data, error } = await db()
    .from("location_allowed_networks")
    .insert(payload)
    .select("*")
    .single();
  if (error) {
    if (error.code === "23505") return jsonError("This office network is already active.", 409);
    throw new Error(error.message);
  }

  await audit(context, {
    action: "office_network.created",
    targetType: "location_allowed_network",
    targetId: data.id,
    after: data,
    note: `Added ${label}`,
  });
  return NextResponse.json(
    { network: serializeOfficeNetwork(data) },
    { status: 201, headers: noStoreHeaders() },
  );
}

export async function updateOfficeNetwork(
  context: DomainContext,
  req: NextRequest,
  networkId: string,
  body: AnyRecord,
) {
  if (!canManageOfficeNetworks(context))
    return jsonError("Only the organization owner can manage office networks.", 403);

  const locId = locationId(context);
  if (!locId) return jsonError("Active workspace location is required.", 400);

  const { data: existing, error: existingError } = await db()
    .from("location_allowed_networks")
    .select("*")
    .eq("id", networkId)
    .eq("location_id", locId)
    .neq("status", "deleted")
    .maybeSingle();

  if (existingError) throw new Error(existingError.message);
  if (!existing) return jsonError("Office network not found.", 404);

  const action = normalizedText(body.action);
  const patch: AnyRecord = { updated_at: new Date().toISOString() };

  if (body.label !== undefined) patch.label = normalizedText(body.label) || existing.label;
  if (body.note !== undefined) patch.note = normalizedText(body.note) || null;

  if (action === "disable") {
    patch.status = "disabled";
  }
  if (action === "enable") patch.status = "active";

  if (action === "replace_with_current_ip") {
    const resolved = resolveRequestIp(req);
    if (!resolved.ip || !resolved.usable)
      return jsonError("The backend cannot see a public office IP for this request.", 400);
    const cidr = ipToSingleHostCidr(resolved.ip);
    if (!cidr) return jsonError("Could not convert the detected IP into an office network.", 400);
    patch.network_cidr = cidr;
    patch.source = "current_ip";
    patch.status = "active";
    patch.last_verified_at = new Date().toISOString();
    patch.last_verified_ip = resolved.ip;
  }

  if (body.networkCidr !== undefined || body.network_cidr !== undefined) {
    const validation = validateManualNetworkInput(
      normalizedText(body.networkCidr ?? body.network_cidr),
    );
    if (!validation.ok) return jsonError(validation.error, 400);
    patch.network_cidr = validation.network;
    patch.source = "manual";
  }

  if (Object.keys(patch).length === 1)
    return jsonError("No office network changes were provided.", 400);

  let data: AnyRecord | null = null;
  let error: AnyRecord | null = null;
  if (action === "disable") {
    const result = await db().rpc("update_office_network_with_active_guard", {
      p_location_id: locId,
      p_network_id: existing.id,
      p_new_status: "disabled",
      p_patch: patch,
    });
    error = result.error;
    const guardedResult = result.data as AnyRecord | null;
    if (guardedResult?.reason === "last_active_network_required") {
      return jsonError(
        "You cannot remove the last active office network while protection is enabled. Add another network first or turn protection off.",
        409,
        "LAST_ACTIVE_NETWORK_REQUIRED",
      );
    }
    if (guardedResult?.reason === "network_not_found")
      return jsonError("Office network not found.", 404);
    data = guardedResult?.network ?? null;
  } else {
    const result = await db()
      .from("location_allowed_networks")
      .update(patch)
      .eq("id", existing.id)
      .select("*")
      .single();
    data = result.data;
    error = result.error;
  }
  if (error) {
    if (error.code === "23505") return jsonError("This office network already exists.", 409);
    throw new Error(error.message);
  }
  if (!data) throw new Error("Office network update returned no row.");

  const auditAction =
    action === "disable"
      ? "office_network.disabled"
      : action === "enable"
        ? "office_network.enabled"
        : action === "replace_with_current_ip"
          ? "office_network.replaced"
          : "office_network.updated";
  await audit(context, {
    action: auditAction,
    targetType: "location_allowed_network",
    targetId: data.id,
    before: existing,
    after: data,
  });
  return NextResponse.json(
    { network: serializeOfficeNetwork(data) },
    { headers: noStoreHeaders() },
  );
}

export async function deleteOfficeNetwork(context: DomainContext, networkId: string) {
  if (!canManageOfficeNetworks(context))
    return jsonError("Only the organization owner can manage office networks.", 403);

  const locId = locationId(context);
  if (!locId) return jsonError("Active workspace location is required.", 400);

  const { data: existing, error: existingError } = await db()
    .from("location_allowed_networks")
    .select("*")
    .eq("id", networkId)
    .eq("location_id", locId)
    .neq("status", "deleted")
    .maybeSingle();

  if (existingError) throw new Error(existingError.message);
  if (!existing) return jsonError("Office network not found.", 404);

  const { data: guardedResult, error } = await db().rpc("update_office_network_with_active_guard", {
    p_location_id: locId,
    p_network_id: existing.id,
    p_new_status: "deleted",
    p_patch: { updated_at: new Date().toISOString() },
  });

  if (error) throw new Error(error.message);
  if (guardedResult?.reason === "last_active_network_required") {
    return jsonError(
      "You cannot remove the last active office network while protection is enabled. Add another network first or turn protection off.",
      409,
      "LAST_ACTIVE_NETWORK_REQUIRED",
    );
  }
  if (guardedResult?.reason === "network_not_found")
    return jsonError("Office network not found.", 404);
  const data = guardedResult?.network;
  if (!data) throw new Error("Office network deletion returned no row.");
  await audit(context, {
    action: "office_network.deleted",
    targetType: "location_allowed_network",
    targetId: data.id,
    before: existing,
    after: data,
  });
  return NextResponse.json({ ok: true }, { headers: noStoreHeaders() });
}

export async function updateOfficeNetworkPolicy(context: DomainContext, body: AnyRecord) {
  if (!canManageOfficeNetworks(context))
    return jsonError("Only the organization owner can manage office network protection.", 403);

  const locId = locationId(context);
  if (!locId) return jsonError("Active workspace location is required.", 400);

  const enabled = body.officeNetworkCheckinEnabled ?? body.office_network_checkin_enabled;
  if (typeof enabled !== "boolean")
    return jsonError("Choose whether office network protection is enabled.", 400);

  const before = { office_network_checkin_enabled: officeNetworkProtectionEnabled(context) };

  let data: AnyRecord | null = null;
  let error: AnyRecord | null = null;
  if (enabled) {
    const result = await db().rpc("enable_office_network_policy_with_active_guard", {
      p_location_id: locId,
    });
    error = result.error;
    const guardedResult = result.data as AnyRecord | null;
    if (guardedResult?.reason === "approved_network_required") {
      return jsonError(
        "Add at least one approved office network before turning on protection.",
        409,
        "APPROVED_NETWORK_REQUIRED",
      );
    }
    data = guardedResult?.location ?? null;
  } else if (body.confirmed !== true) {
    return jsonError(
      "Confirm that office check-in will be allowed from any internet connection before turning protection off.",
      400,
      "CONFIRMATION_REQUIRED",
    );
  } else {
    const result = await db()
      .from("locations")
      .update({ office_network_checkin_enabled: false })
      .eq("id", locId)
      .select("*")
      .single();
    data = result.data;
    error = result.error;
  }

  if (error) throw new Error(error.message);
  if (!data) throw new Error("Office network policy update returned no row.");
  // Every other route reads this flag off the cached auth context.
  clearUserRecordsCache();

  const action = enabled ? "office_network_policy.enabled" : "office_network_policy.disabled";
  await audit(context, {
    action,
    targetType: "location",
    targetId: locId,
    before,
    after: { office_network_checkin_enabled: Boolean(data.office_network_checkin_enabled) },
  });

  return NextResponse.json(
    { officeNetworkCheckinEnabled: Boolean(data.office_network_checkin_enabled) },
    { headers: noStoreHeaders() },
  );
}

export function officeNetworkHeaders() {
  return noStoreHeaders();
}

export function describeIpForOwner(ip: string | null | undefined) {
  const kind = classifyIp(ip);
  return { ip: ip ?? null, ipMasked: maskIp(ip), kind, usable: kind === "public" };
}
