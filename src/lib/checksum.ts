import { sha256 } from "@noble/hashes/sha2.js";

const STEP = 4 * 1024 * 1024;
const SMALL = 48 * 1024 * 1024;
const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

/** SHA-256 of a file. Large files are read in steps, so the memory of a phone is enough. */
export async function checksum(size: number, read: (from: number, to: number) => Promise<ArrayBuffer>): Promise<string> {
  if (size <= SMALL && globalThis.crypto?.subtle) return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", await read(0, size))));
  const hash = sha256.create();
  for (let from = 0; from < size; from += STEP) {
    hash.update(new Uint8Array(await read(from, Math.min(size, from + STEP))));
    // Lets the page react between the steps.
    await new Promise((resolve) => setTimeout(resolve));
  }
  return hex(hash.digest());
}
