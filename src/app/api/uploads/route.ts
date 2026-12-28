import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { noteFolder, requireRole, requireSameSite } from "@/lib/access";
import { createUploadSession, DriveError, placeUpload, putChunk, requirePlace } from "@/lib/drive";
import { json, respond } from "@/lib/http";
import { mediaType } from "@/lib/media-types";
import { seal, unseal } from "@/lib/seal";
import { noteUpload } from "@/lib/social";

type Ticket = { uri: string; size: number };
const WEEK = 7 * 86_400;

const MAX_CHUNK = 16 * 1024 * 1024;
const TICKET = "x-upload-ticket";
const bad = (message: string, code = "bad_request") => new DriveError(400, code, message);

async function openTicket(req: NextRequest): Promise<Ticket> {
  await requireRole(req, "uploader");
  const ticket = unseal<Ticket>("upload", req.headers.get(TICKET));
  if (!ticket) throw new DriveError(410, "session_expired", "The upload session is not valid.");
  return ticket;
}

/** Drive allows 124 bytes for a property name and value together. */
function shorten(name: string): string {
  while (Buffer.byteLength(name) > 100) name = [...name].slice(0, -1).join("");
  return name;
}

/** Starts an upload, or asks what to do when an identical file is already in the folder. */
export const POST = (req: NextRequest) =>
  respond(async () => {
    requireSameSite(req);
    await requireRole(req, "uploader");
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") throw bad("Invalid request.");
    const name = String(body.name ?? "").replace(/[\p{Cc}/\\]/gu, "_").slice(0, 250);
    const size = Number(body.size);
    if (!name) throw bad("The file has no name.");
    if (!Number.isSafeInteger(size) || size <= 0) throw bad("This file is empty.", "bad_file");
    const type = mediaType(name, String(body.type ?? ""));
    if (!type) throw bad("Only photos and videos can be added.", "bad_file");
    const { person: folder } = await requirePlace(String(body.folderId ?? ""));
    if (!folder) throw bad("Choose or create your folder first.");

    await noteFolder(req, folder.name);
    const place = await placeUpload({
      folderId: folder.id, name, size,
      sha: /^[0-9a-f]{64}$/.test(String(body.sha)) ? body.sha : null,
      key: String(body.key ?? randomUUID()).slice(0, 64),
      onDuplicate: body.onDuplicate === "keep" || body.onDuplicate === "replace" ? body.onDuplicate : null,
    });
    if (!("name" in place)) return json(place);

    const modified = Number(body.lastModified);
    const lastModified = modified > 0 && modified <= 8.64e15 ? modified : null;
    const uri = await createUploadSession({ folderId: folder.id, name: place.name, originalName: name, size, type, uploader: shorten(folder.name), lastModified });
    return json({ ticket: seal("upload", { uri, size }, WEEK), name: place.name });
  });

/** Passes one chunk to Drive unchanged. */
export const PUT = (req: NextRequest) =>
  respond(async () => {
    const { uri, size } = await openTicket(req);
    const start = Number(req.headers.get("x-upload-offset"));
    const declared = Number(req.headers.get("content-length"));
    if (!(declared > 0 && declared <= MAX_CHUNK)) throw bad("Invalid chunk size.");
    const chunk = await req.arrayBuffer();
    if (chunk.byteLength !== declared) throw new DriveError(502, "drive_unavailable", "The connection dropped.");
    if (!Number.isSafeInteger(start) || start < 0 || start + chunk.byteLength > size) throw bad("Invalid chunk.");
    const state = await putChunk(uri, `bytes ${start}-${start + chunk.byteLength - 1}/${size}`, chunk);
    if (state.done) await noteUpload(req, state.item.id);
    return json(state);
  });

/** Says how much of the file Drive already has, so an interrupted upload can continue. */
export const GET = (req: NextRequest) =>
  respond(async () => {
    const { uri, size } = await openTicket(req);
    const state = await putChunk(uri, `bytes */${size}`, null);
    if (state.done) await noteUpload(req, state.item.id);
    return json(state);
  });
