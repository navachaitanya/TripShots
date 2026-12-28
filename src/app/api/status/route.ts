import type { NextRequest } from "next/server";
import { formatDuration } from "@/lib/client";
import { DriveError } from "@/lib/drive";
import { json, respond } from "@/lib/http";
import { workload } from "@/lib/live";

/** Tells setup-deploy-run.sh whether an update would interrupt someone. Only answers on the server itself. */
export const GET = (req: NextRequest) =>
  respond(async () => {
    // nginx adds this header to everything that comes from outside.
    if (req.headers.has("x-real-ip")) throw new DriveError(404, "not_found", "Not found.");
    const { uploading, downloading, playing, secondsLeft } = await workload();
    const busy = uploading + downloading + playing > 0;
    const text = `${uploading} uploading${uploading && secondsLeft !== null ? ` (${formatDuration(secondsLeft)} left)` : ""}, ${downloading} downloading, ${playing} playing a video`;
    return json({ busy, text });
  });
