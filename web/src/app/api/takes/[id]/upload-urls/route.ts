import { uploadUrls } from "@/server/recording/takes";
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
    const body = (await readJsonBody(request)) as { seqs?: number[] };
    const seqs = Array.isArray(body.seqs)
      ? body.seqs.filter((seq) => Number.isInteger(seq) && seq >= 0)
      : [];
    const result = await uploadUrls(user.id, id, seqs);
    return Response.json(result);
  } catch (error) {
    return failureResponse(error);
  }
}
