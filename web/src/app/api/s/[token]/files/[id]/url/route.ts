import { eq } from "drizzle-orm";
import { resolveShare, sharedFileAllowed } from "@/server/calls/share";
import { db } from "@/server/db";
import { mediaFiles } from "@/server/db/schema";
import { blobReadUrl } from "@/server/storage/blob";

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string; id: string }> },
) {
  const { token, id } = await context.params;
  const row = await resolveShare(token);
  if (!row) {
    return Response.json(
      { error: { message: "This link isn't available. Ask the person who sent it for a new one." } },
      { status: 404 },
    );
  }
  const body = (await request.json().catch(() => ({}))) as { purpose?: string };
  const purpose = body.purpose === "download" ? "download" : "play";
  if (purpose === "download" && !row.share.allowDownload) {
    return Response.json({ error: { message: "Not found." } }, { status: 404 });
  }
  const [file] = await db.select().from(mediaFiles).where(eq(mediaFiles.id, id));
  if (!file || file.callId !== row.call.id) {
    return Response.json({ error: { message: "Not found." } }, { status: 404 });
  }
  if (!sharedFileAllowed(row.share, file.kind)) {
    return Response.json({ error: { message: "Not found." } }, { status: 404 });
  }
  const url = await blobReadUrl(file.blobPath, purpose === "download" ? 60 : 10);
  return Response.json({ url });
}
