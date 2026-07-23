import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { verifyIpnSignature } from "../src/server/services/sslcommerz-signature.ts";

const STORE_PW = "testpass@ssl";

function md5(input: string) {
  return createHash("md5").update(input).digest("hex");
}

// Independently encodes the SSLCommerz verify_sign algorithm to produce a valid
// signed payload for the fields provided.
function signed(fields: Record<string, string>): Record<string, string> {
  const data: Record<string, string> = { ...fields, store_passwd: md5(STORE_PW) };
  const hashString = Object.keys(data)
    .sort()
    .map((key) => `${key}=${data[key]}`)
    .join("&");
  return { ...fields, verify_key: Object.keys(fields).join(","), verify_sign: md5(hashString) };
}

const base = { tran_id: "OL-1", amount: "100.00", currency: "BDT", status: "VALID", val_id: "v1" };

test("verifyIpnSignature accepts a correctly signed payload", () => {
  assert.equal(verifyIpnSignature(signed(base), STORE_PW), true);
});

test("verifyIpnSignature rejects a payload tampered after signing", () => {
  const payload = signed(base);
  payload.amount = "1.00";
  assert.equal(verifyIpnSignature(payload, STORE_PW), false);
});

test("verifyIpnSignature rejects a wrong store password", () => {
  assert.equal(verifyIpnSignature(signed(base), "wrong-password"), false);
});

test("verifyIpnSignature returns false when verify_sign/verify_key are missing", () => {
  assert.equal(verifyIpnSignature({ ...base }, STORE_PW), false);
});
