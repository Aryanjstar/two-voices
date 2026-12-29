import { saveConsents } from "@/server/calls/consent";
import {
  failureResponse,
  readJsonBody,
  requireSameOrigin,
  requireVerifiedRequest,
} from "@/server/http";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    requireSameOrigin(request);
    const user = await requireVerifiedRequest(request);
    const { id } = await context.params;
    const body = await readJsonBody(request);
    const consent = await saveConsents(user.id, id, body);
    return Response.json({ consent });
  } catch (error) {
    return failureResponse(error);
  }
}
