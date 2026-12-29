import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, test } from "vitest";
import { POST as createShareRoute } from "@/app/api/calls/[id]/shares/route";
import { DELETE as revokeShareRoute } from "@/app/api/shares/[id]/route";
import { GET as sharedRoute } from "@/app/api/s/[token]/route";
import { acceptInvite, createCall } from "@/server/calls/service";
import { db } from "@/server/db";
import { calls, shareLinks, users } from "@/server/db/schema";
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

describe("share and delete", () => {
  beforeEach(async () => {
    await resetAuthTables();
  });

  test("5.10 partner cannot create or revoke a share link", async () => {
    const host = await verifiedUser("share-host");
    const partner = await verifiedUser("share-partner");
    const created = await createCall(host.user.id, {
      title: "Share later",
      kind: "sample",
      language: "en",
    });
    await acceptInvite(partner.user.id, created.call.inviteCode);
    await db
      .update(calls)
      .set({ status: "ended", recordingStatus: "ready" })
      .where(eq(calls.id, created.call.id));

    const partnerCreate = await createShareRoute(
      new Request(`${AUTH_ORIGIN}/api/calls/${created.call.id}/shares`, {
        method: "POST",
        headers: {
          origin: AUTH_ORIGIN,
          cookie: partner.cookie,
          "content-type": "application/json",
        },
        body: JSON.stringify({}),
      }),
      { params: Promise.resolve({ id: created.call.id }) },
    );
    expect(partnerCreate.status).toBe(403);
    const partnerBody = (await partnerCreate.json()) as {
      error: { reason?: string };
    };
    expect(partnerBody.error.reason).toBe("HOST_ONLY");

    const hostCreate = await createShareRoute(
      new Request(`${AUTH_ORIGIN}/api/calls/${created.call.id}/shares`, {
        method: "POST",
        headers: {
          origin: AUTH_ORIGIN,
          cookie: host.cookie,
          "content-type": "application/json",
        },
        body: JSON.stringify({ includeVideo: false, days: 7 }),
      }),
      { params: Promise.resolve({ id: created.call.id }) },
    );
    expect(hostCreate.status).toBe(200);
    const hostBody = (await hostCreate.json()) as {
      share: { id: string; url: string };
    };
    const token = hostBody.share.url.split("/s/")[1]!;

    const partnerRevoke = await revokeShareRoute(
      new Request(`${AUTH_ORIGIN}/api/shares/${hostBody.share.id}`, {
        method: "DELETE",
        headers: { origin: AUTH_ORIGIN, cookie: partner.cookie },
      }),
      { params: Promise.resolve({ id: hostBody.share.id }) },
    );
    expect(partnerRevoke.status).toBe(403);

    const missing = await sharedRoute(new Request(`${AUTH_ORIGIN}/api/s/not-a-token`), {
      params: Promise.resolve({ token: "not-a-token" }),
    });
    expect(missing.status).toBe(404);

    await revokeShareRoute(
      new Request(`${AUTH_ORIGIN}/api/shares/${hostBody.share.id}`, {
        method: "DELETE",
        headers: { origin: AUTH_ORIGIN, cookie: host.cookie },
      }),
      { params: Promise.resolve({ id: hostBody.share.id }) },
    );
    const revoked = await sharedRoute(
      new Request(`${AUTH_ORIGIN}/api/s/${token}`),
      { params: Promise.resolve({ token }) },
    );
    expect(revoked.status).toBe(404);
  });

  test("5.8 unknown, expired and revoked links all return 404", async () => {
    const host = await verifiedUser("share-gone-host");
    const partner = await verifiedUser("share-gone-partner");
    const created = await createCall(host.user.id, {
      title: "Share gone",
      kind: "sample",
      language: "en",
    });
    await acceptInvite(partner.user.id, created.call.inviteCode);
    await db
      .update(calls)
      .set({ status: "ended", recordingStatus: "ready" })
      .where(eq(calls.id, created.call.id));

    const unknown = await sharedRoute(
      new Request(`${AUTH_ORIGIN}/api/s/invented-token`),
      { params: Promise.resolve({ token: "invented-token" }) },
    );
    expect(unknown.status).toBe(404);

    const hostCreate = await createShareRoute(
      new Request(`${AUTH_ORIGIN}/api/calls/${created.call.id}/shares`, {
        method: "POST",
        headers: {
          origin: AUTH_ORIGIN,
          cookie: host.cookie,
          "content-type": "application/json",
        },
        body: JSON.stringify({ days: 7 }),
      }),
      { params: Promise.resolve({ id: created.call.id }) },
    );
    const hostBody = (await hostCreate.json()) as {
      share: { id: string; url: string };
    };
    const token = hostBody.share.url.split("/s/")[1]!;
    await db
      .update(shareLinks)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(shareLinks.id, hostBody.share.id));
    const expired = await sharedRoute(
      new Request(`${AUTH_ORIGIN}/api/s/${token}`),
      { params: Promise.resolve({ token }) },
    );
    expect(expired.status).toBe(404);

    const second = await createShareRoute(
      new Request(`${AUTH_ORIGIN}/api/calls/${created.call.id}/shares`, {
        method: "POST",
        headers: {
          origin: AUTH_ORIGIN,
          cookie: host.cookie,
          "content-type": "application/json",
        },
        body: JSON.stringify({ days: 7 }),
      }),
      { params: Promise.resolve({ id: created.call.id }) },
    );
    const secondBody = (await second.json()) as {
      share: { id: string; url: string };
    };
    const secondToken = secondBody.share.url.split("/s/")[1]!;
    await revokeShareRoute(
      new Request(`${AUTH_ORIGIN}/api/shares/${secondBody.share.id}`, {
        method: "DELETE",
        headers: { origin: AUTH_ORIGIN, cookie: host.cookie },
      }),
      { params: Promise.resolve({ id: secondBody.share.id }) },
    );
    const revoked = await sharedRoute(
      new Request(`${AUTH_ORIGIN}/api/s/${secondToken}`),
      { params: Promise.resolve({ token: secondToken }) },
    );
    expect(revoked.status).toBe(404);
  });
});
