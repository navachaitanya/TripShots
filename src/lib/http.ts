import "server-only";
import { DriveError } from "./drive";

/** Runs a route and turns errors into a small JSON body the page can act on. */
export async function respond(run: () => Promise<Response>): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof DriveError) {
      return Response.json({ code: error.code, message: error.message }, { status: error.status, headers: { "Cache-Control": "no-store" } });
    }
    if ((error as Error)?.name === "AbortError") return new Response(null, { status: 499 });
    console.error(error);
    return Response.json({ code: "drive_unavailable", message: "Google Drive is not responding." }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}

/** Makes the browser save the answer under this name. */
export const attachment = (name: string, kind = "attachment") =>
  `${kind}; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`;

export const json = (data: unknown) => Response.json(data, { headers: { "Cache-Control": "no-store" } });
