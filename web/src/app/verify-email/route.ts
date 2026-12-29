import { auth, withClientAddress } from "@/server/auth";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const target = new URL(`/api/auth/verify-email${url.search}`, url.origin);
  return auth.handler(
    withClientAddress(
      new Request(target, {
        method: "GET",
        headers: request.headers,
      }),
    ),
  );
}
