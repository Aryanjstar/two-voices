import { handleLivekitWebhook } from "@/server/livekit/webhook";
import { failureResponse } from "@/server/http";

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    await handleLivekitWebhook(rawBody, request.headers.get("authorization"));
    return Response.json({ ok: true });
  } catch (error) {
    return failureResponse(error);
  }
}
