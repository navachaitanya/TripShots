import { listFolders } from "@/lib/drive";
import { json, respond } from "@/lib/http";

export const dynamic = "force-dynamic";

export const GET = () => respond(async () => json({ folders: await listFolders() }));
