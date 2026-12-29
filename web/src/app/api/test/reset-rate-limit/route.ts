import { sql } from "drizzle-orm";
import { db } from "@/server/db";

export async function POST() {
  if (process.env.AUTH_CAPTURE_EMAIL !== "1") {
    return new Response("Not found", { status: 404 });
  }
  await db.execute(sql`truncate table rate_limits`);
  return Response.json({ ok: true });
}
