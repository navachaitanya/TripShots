import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { DriveError } from "./drive";

export type UploadTicket = { uri: string; size: number };

function key() {
  const secret = process.env.APP_SECRET ?? "";
  if (secret.length < 32) throw new DriveError(503, "not_configured", "APP_SECRET must have at least 32 characters.");
  return createHash("sha256").update(secret).digest();
}

/** Encrypts the Drive session address, so the browser can hold it without reading or changing it. */
export function seal(ticket: UploadTicket): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(ticket), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url");
}

export function unseal(value: string | null): UploadTicket {
  const secret = key();
  try {
    const raw = Buffer.from(value ?? "", "base64url");
    const decipher = createDecipheriv("aes-256-gcm", secret, raw.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(raw.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8"));
  } catch {
    throw new DriveError(410, "session_expired", "The upload session is not valid.");
  }
}
