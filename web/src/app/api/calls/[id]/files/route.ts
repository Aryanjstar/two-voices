import { and, eq } from "drizzle-orm";
import { getCallFor } from "@/server/calls/service";
import { apiError } from "@/server/api-error";
import { db } from "@/server/db";
import { mediaFiles } from "@/server/db/schema";
import { failureResponse, requireVerifiedRequest } from "@/server/http";
import { blobReadUrl } from "@/server/storage/blob";
import { downloadName } from "@/server/recording/pack";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const user = await requireVerifiedRequest(request);
    const { id } = await context.params;
    const call = await getCallFor(user.id, id);
    if (!call) return apiError("NOT_FOUND");
    let files = await db
      .select()
      .from(mediaFiles)
      .where(and(eq(mediaFiles.callId, id), eq(mediaFiles.isCurrent, true)));
    if (!files.some((file) => file.kind === "stereo" || file.kind === "track")) {
      files = await db.select().from(mediaFiles).where(eq(mediaFiles.callId, id));
    }
    const withUrls = await Promise.all(
      files.map(async (file) => ({
        id: file.id,
        kind: file.kind,
        participantId: file.participantId,
        source: file.source,
        url: await blobReadUrl(file.blobPath, 120, downloadName(call, file)),
      })),
    );
    return Response.json({ files: withUrls });
  } catch (error) {
    return failureResponse(error);
  }
}
