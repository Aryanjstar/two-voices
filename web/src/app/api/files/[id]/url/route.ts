import { eq } from "drizzle-orm";
import { getCallFor } from "@/server/calls/service";
import { apiError } from "@/server/api-error";
import { db } from "@/server/db";
import { mediaFiles } from "@/server/db/schema";
import {
  failureResponse,
  readJsonBody,
  requireSameOrigin,
  requireVerifiedRequest,
} from "@/server/http";
import { blobReadUrl } from "@/server/storage/blob";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    requireSameOrigin(request);
    const user = await requireVerifiedRequest(request);
    const { id } = await context.params;
    const body = (await readJsonBody(request)) as { purpose?: string };
    const purpose = body.purpose === "download" ? "download" : "play";
    const [file] = await db.select().from(mediaFiles).where(eq(mediaFiles.id, id));
    if (!file) return apiError("NOT_FOUND");
    const call = await getCallFor(user.id, file.callId);
    if (!call) return apiError("NOT_FOUND");
    const url = await blobReadUrl(file.blobPath, purpose === "download" ? 60 : 10);
    return Response.json({ url, purpose });
  } catch (error) {
    return failureResponse(error);
  }
}
