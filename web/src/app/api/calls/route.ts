import { createCall, listCallsFor, type CreateCallInput } from "@/server/calls/service";
import {
  failureResponse,
  readJsonBody,
  requireSameOrigin,
  requireVerifiedRequest,
} from "@/server/http";

export async function GET(request: Request) {
  try {
    const user = await requireVerifiedRequest(request);
    const cursor = new URL(request.url).searchParams.get("cursor");
    const calls = await listCallsFor(user.id, cursor);
    return Response.json({ calls });
  } catch (error) {
    return failureResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const user = await requireVerifiedRequest(request);
    const body = (await readJsonBody(request)) as CreateCallInput;
    const created = await createCall(user.id, body);
    return Response.json(
      {
        call: {
          id: created.call.id,
          status: created.call.status,
          recordingStatus: created.call.recordingStatus,
        },
        inviteUrl: created.inviteUrl,
      },
      { status: 201 },
    );
  } catch (error) {
    return failureResponse(error);
  }
}
