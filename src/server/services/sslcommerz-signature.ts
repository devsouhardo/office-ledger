import { createHash } from "node:crypto";

function md5Hex(input: string) {
  return createHash("md5").update(input).digest("hex");
}

function asText(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

// Verifies the SSLCommerz callback/IPN hash (verify_sign) so a forged notification
// cannot be processed. Algorithm per SSLCommerz: collect the fields named in
// verify_key, add store_passwd = md5(store password), sort keys ascending, join as
// key=value&..., md5 the result, and compare to verify_sign.
export function verifyIpnSignature(payload: Record<string, unknown>, storePassword: string) {
  const verifySign = asText(payload.verify_sign).toLowerCase();
  const verifyKey = asText(payload.verify_key);
  if (!verifySign || !verifyKey) return false;

  const data: Record<string, string> = {};
  for (const field of verifyKey
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean)) {
    const value = payload[field];
    if (value !== undefined && value !== null) data[field] = String(value);
  }
  data.store_passwd = md5Hex(storePassword);

  const hashString = Object.keys(data)
    .sort()
    .map((key) => `${key}=${data[key]}`)
    .join("&");
  return md5Hex(hashString) === verifySign;
}
