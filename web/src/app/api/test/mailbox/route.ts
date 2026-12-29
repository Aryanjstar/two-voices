import { mailbox } from "@/server/mailbox";

export async function GET() {
  if (process.env.AUTH_CAPTURE_EMAIL !== "1") {
    return new Response("Not found", { status: 404 });
  }
  const last = mailbox.at(-1);
  if (!last) {
    return Response.json({ url: null }, { status: 404 });
  }
  return Response.json({ url: last.url, kind: last.kind });
}
