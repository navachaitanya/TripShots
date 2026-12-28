/** Removes characters that are invisible or confusing in a folder name, and limits its length. */
export function cleanFolderName(value: unknown, limit = 40): string {
  const name = String(value ?? "").replace(/[\p{Cc}\p{Cf}/\\]/gu, " ").replace(/\s+/g, " ").trim();
  return [...name].slice(0, limit).join("").trim();
}
