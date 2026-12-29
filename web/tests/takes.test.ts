import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, test } from "vitest";
import { POST as openTakeRoute } from "@/app/api/calls/[id]/takes/route";
import { POST as confirmChunkRoute } from "@/app/api/takes/[id]/chunks/route";
import { POST as closeTakeRoute } from "@/app/api/takes/[id]/close/route";
import { acceptInvite, createCall } from "@/server/calls/service";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";
import {
  AUTH_ORIGIN,
  resetAuthTables,
  signUpAndVerify,
} from "./auth-helpers";

async function verifiedUser(prefix: string) {
  const email = `${prefix}-${crypto.randomUUID()}@example.com`;
  const { cookie } = await signUpAndVerify(email);
  const [user] = await db.select().from(users).where(eq(users.email, email));
  if (!user || !cookie) throw new Error("verified user missing");
  return { user, cookie };
}

function chunkBody(seq: number, sha256: string) {
  return {
    seq,
    firstFrame: seq * 240_000,
    frameCount: 240_000,
    bytes: 720_000,
    sha256,
    blobPath: `user/take/${seq}`,
  };
}

describe("take uploads", () => {
  beforeEach(async () => {
    await resetAuthTables();
  });

  test("3.17 same piece twice; same number with other content; piece after closing", async () => {
    const host = await verifiedUser("take-host");
    const partner = await verifiedUser("take-partner");
    const created = await createCall(host.user.id, {
      title: "Upload pieces",
      kind: "sample",
      language: "en",
    });
    await acceptInvite(partner.user.id, created.call.inviteCode);

    const opened = await openTakeRoute(
      new Request(`${AUTH_ORIGIN}/api/calls/${created.call.id}/takes`, {
        method: "POST",
        headers: { origin: AUTH_ORIGIN, cookie: host.cookie },
      }),
      { params: Promise.resolve({ id: created.call.id }) },
    );
    expect(opened.status).toBe(200);
    const { takeId } = (await opened.json()) as { takeId: string };

    const first = await confirmChunkRoute(
      new Request(`${AUTH_ORIGIN}/api/takes/${takeId}/chunks`, {
        method: "POST",
        headers: {
          origin: AUTH_ORIGIN,
          cookie: host.cookie,
          "content-type": "application/json",
        },
        body: JSON.stringify(chunkBody(0, "aaa")),
      }),
      { params: Promise.resolve({ id: takeId }) },
    );
    expect(first.status).toBe(200);

    const again = await confirmChunkRoute(
      new Request(`${AUTH_ORIGIN}/api/takes/${takeId}/chunks`, {
        method: "POST",
        headers: {
          origin: AUTH_ORIGIN,
          cookie: host.cookie,
          "content-type": "application/json",
        },
        body: JSON.stringify(chunkBody(0, "aaa")),
      }),
      { params: Promise.resolve({ id: takeId }) },
    );
    expect(again.status).toBe(200);

    const mismatch = await confirmChunkRoute(
      new Request(`${AUTH_ORIGIN}/api/takes/${takeId}/chunks`, {
        method: "POST",
        headers: {
          origin: AUTH_ORIGIN,
          cookie: host.cookie,
          "content-type": "application/json",
        },
        body: JSON.stringify(chunkBody(0, "bbb")),
      }),
      { params: Promise.resolve({ id: takeId }) },
    );
    expect(mismatch.status).toBe(409);

    const closed = await closeTakeRoute(
      new Request(`${AUTH_ORIGIN}/api/takes/${takeId}/close`, {
        method: "POST",
        headers: {
          origin: AUTH_ORIGIN,
          cookie: host.cookie,
          "content-type": "application/json",
        },
        body: JSON.stringify({ chunkCount: 1, frameCount: 240_000 }),
      }),
      { params: Promise.resolve({ id: takeId }) },
    );
    expect(closed.status).toBe(200);

    const afterClose = await confirmChunkRoute(
      new Request(`${AUTH_ORIGIN}/api/takes/${takeId}/chunks`, {
        method: "POST",
        headers: {
          origin: AUTH_ORIGIN,
          cookie: host.cookie,
          "content-type": "application/json",
        },
        body: JSON.stringify(chunkBody(1, "ccc")),
      }),
      { params: Promise.resolve({ id: takeId }) },
    );
    expect(afterClose.status).toBe(409);
    const afterBody = (await afterClose.json()) as {
      error: { reason?: string };
    };
    expect(afterBody.error.reason).toBe("UPLOAD_CLOSED");
  });
});
