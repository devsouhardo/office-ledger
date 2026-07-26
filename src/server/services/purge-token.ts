import { createHmac, timingSafeEqual } from "node:crypto";

export const PURGE_CONFIRM_TTL_SECONDS = 300; // 5 minutes

export function normalizedText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  );
}

export function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

export function createPurgeToken(
  organizationId: string,
  accessKey: string,
  ttlSeconds = PURGE_CONFIRM_TTL_SECONDS,
): { token: string; expiresAt: number } {
  const expiresAt = Date.now() + ttlSeconds * 1000;
  const signature = createHmac("sha256", accessKey)
    .update(`purge:${organizationId}:${expiresAt}`)
    .digest("hex");
  return { token: `${expiresAt}.${signature}`, expiresAt };
}

export function validatePurgeToken(
  rawToken: string,
  organizationId: string,
  accessKey: string,
): { valid: boolean; expired: boolean; error: string | null } {
  const [expiresRaw, signature] = rawToken.split(".");
  const expiresAt = Number(expiresRaw);

  if (!Number.isFinite(expiresAt) || !signature) {
    return { valid: false, expired: false, error: "Invalid confirmation token format." };
  }
  if (expiresAt <= Date.now()) {
    return {
      valid: false,
      expired: true,
      error: "Confirmation token has expired. Please re-confirm.",
    };
  }

  const expectedSig = createHmac("sha256", accessKey)
    .update(`purge:${organizationId}:${expiresAt}`)
    .digest("hex");
  if (!signature || !safeEqual(signature, expectedSig)) {
    return { valid: false, expired: false, error: "Invalid confirmation token." };
  }

  return { valid: true, expired: false, error: null };
}

export function hashPurgeToken(rawToken: string, accessKey: string): string {
  return createHmac("sha256", accessKey).update(rawToken).digest("hex");
}
