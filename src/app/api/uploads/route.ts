import type { NextRequest } from "next/server";
import { createUploadSession, DriveError, findDuplicate, putChunk, requireFolder } from "@/lib/drive";
import { json, respond } from "@/lib/http";
import { mediaType } from "@/lib/media-types";
import { seal, unseal } from "@/lib/seal";

const MAX_CHUNK = 16 * 1024 * 1024;
const TICKET = "x-upload-ticket";
const bad = (message: string, code = "bad_request") => new DriveError(400, code, message);

/** Drive allows 124 bytes for a property name and value together. */
function cleanName(value: unknown): string {
  let name = String(value ?? "").replace(/[\p{Cc}\p{Cf}]/gu, "").replace(/\s+/g, " ").trim();
  while (Buffer.byteLength(name) > 100) name = [...name].slice(0, -1).join("");
  return name;
}

/** Starts an upload. Nothing is sent to Drive when the same file is already in the folder. */
export const POST = (req: NextRequest) =>
  respond(async () => {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") throw bad("Invalid request.");
    const uploader = cleanName(body.uploader);
    const name = String(body.name ?? "").replace(/[\p{Cc}/\\]/gu, "_").slice(0, 250);
    const size = Number(body.size);
    if (!uploader) throw bad("Enter your name first.");
    if (!name) throw bad("The file has no name.");
    if (!Number.isSafeInteger(size) || size <= 0) throw bad("This file is empty.", "bad_file");
    const type = mediaType(name, String(body.type ?? ""));
    if (!type) throw bad("Only photos and videos can be added.", "bad_file");
    const folder = await requireFolder(String(body.folderId ?? ""));

    const duplicate = await findDuplicate(folder.id, name, size);
    if (duplicate) return json({ duplicate });

    const modified = Number(body.lastModified);
    const lastModified = modified > 0 && modified <= 8.64e15 ? modified : null;
    const uri = await createUploadSession({ folderId: folder.id, name, size, type, uploader, lastModified });
    return json({ ticket: seal({ uri, size }) });
  });

/** Passes one chunk to Drive unchanged. */
export const PUT = (req: NextRequest) =>
  respond(async () => {
    const { uri, size } = unseal(req.headers.get(TICKET));
    const start = Number(req.headers.get("x-upload-offset"));
    const declared = Number(req.headers.get("content-length"));
    if (!(declared > 0 && declared <= MAX_CHUNK)) throw bad("Invalid chunk size.");
    const chunk = await req.arrayBuffer();
    if (chunk.byteLength !== declared) throw new DriveError(502, "drive_unavailable", "The connection dropped.");
    if (!Number.isSafeInteger(start) || start < 0 || start + chunk.byteLength > size) throw bad("Invalid chunk.");
    return json(await putChunk(uri, `bytes ${start}-${start + chunk.byteLength - 1}/${size}`, chunk));
  });

/** Says how much of the file Drive already has, so an interrupted upload can continue. */
export const GET = (req: NextRequest) =>
  respond(async () => {
    const { uri, size } = unseal(req.headers.get(TICKET));
    return json(await putChunk(uri, `bytes */${size}`, null));
  });
