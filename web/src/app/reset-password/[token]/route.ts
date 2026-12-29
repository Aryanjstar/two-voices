import { auth, withClientAddress } from "@/server/auth";

export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  const url = new URL(request.url);
  const target = new URL(
    `/api/auth/reset-password/${encodeURIComponent(token)}${url.search}`,
    url.origin,
  );
  return auth.handler(
    withClientAddress(
      new Request(target, {
        method: "GET",
        headers: request.headers,
      }),
    ),
  );
}
