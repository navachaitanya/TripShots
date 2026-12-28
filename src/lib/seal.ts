import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { DriveError } from "./drive";

function key() {
  const secret = process.env.APP_SECRET ?? "";
  if (secret.length < 32) throw new DriveError(503, "not_configured", "APP_SECRET must have at least 32 characters.");
  return createHash("sha256").update(secret).digest();
}

/**
 * Encrypts data the browser may hold but not read or change. The purpose is part of the seal,
 * so something made for one use is not accepted for another.
 */
export function seal(purpose: string, data: object, seconds: number): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv).setAAD(Buffer.from(purpose));
  const body = JSON.stringify({ data, until: Date.now() + seconds * 1000 });
  const sealed = Buffer.concat([cipher.update(body, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), sealed]).toString("base64url");
}

/** Returns null when the value is missing, changed, expired or made for something else. */
export function unseal<T>(purpose: string, value: string | null | undefined): T | null {
  if (!value) return null;
  const secret = key();
  try {
    const raw = Buffer.from(value, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", secret, raw.subarray(0, 12), { authTagLength: 16 });
    decipher.setAAD(Buffer.from(purpose)).setAuthTag(raw.subarray(12, 28));
    const { data, until } = JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8"));
    return until > Date.now() ? data : null;
  } catch {
    return null;
  }
}
