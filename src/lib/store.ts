import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const DATA_DIR = process.env.DATA_DIR ?? join(process.cwd(), "data");

/** Replaces the file in one step, so a crash cannot leave half of it. */
export async function writeData(name: string, text: string): Promise<void> {
  await mkdir(DATA_DIR, { recursive: true });
  const file = join(DATA_DIR, name);
  const temporary = `${file}.${randomBytes(4).toString("hex")}`;
  await writeFile(temporary, text, { mode: 0o600 });
  await rename(temporary, file);
}
