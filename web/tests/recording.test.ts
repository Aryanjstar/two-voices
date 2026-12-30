import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { POST as consentRoute } from "@/app/api/calls/[id]/consents/route";
import { POST as recordingRoute } from "@/app/api/calls/[id]/recording/route";
import { acceptInvite, createCall } from "@/server/calls/service";
import { db } from "@/server/db";
import { calls, serverRecordings, users } from "@/server/db/schema";
import { maybeStartRecording } from "@/server/recording/service";
import {
  AUTH_ORIGIN,
  resetAuthTables,
  signUpAndVerify,
} from "./auth-helpers";

let connected: string[] = [];
vi.mock("@/server/livekit/client", async (original) => ({
  ...(await original<typeof import("@/server/livekit/client")>()),
  connectedIdentities: async () => connected,
}));
vi.mock("@/server/livekit/egress", async (original) => ({
  ...(await original<typeof import("@/server/livekit/egress")>()),
  startDualAudioEgress: async () => `audio-${crypto.randomUUID()}`,
  startVideoEgress: async () => `video-${crypto.randomUUID()}`,
}));

async function verifiedUser(prefix: string) {
  const email = `${prefix}-${crypto.randomUUID()}@example.com`;
  const { cookie } = await signUpAndVerify(email);
  const [user] = await db.select().from(users).where(eq(users.email, email));
  if (!user || !cookie) throw new Error("verified user missing");
  return { user, cookie };
}

describe("recording start", () => {
  beforeEach(async () => {
    await resetAuthTables();
  });

  test("3.3 does not start recording until both people agree", async () => {
    const host = await verifiedUser("rec-host");
    const partner = await verifiedUser("rec-partner");
    const created = await createCall(host.user.id, {
      title: "Record later",
      kind: "sample",
      language: "en",
    });
    await acceptInvite(partner.user.id, created.call.inviteCode);
    await db
      .update(calls)
      .set({ status: "live", startedAt: new Date() })
      .where(eq(calls.id, created.call.id));

    await maybeStartRecording(created.call.id);
    const [before] = await db
      .select()
      .from(calls)
      .where(eq(calls.id, created.call.id));
    expect(before?.recordingStatus).toBe("none");

    const grant = {
      noticeVersion: "2027-01",
      noticeLocale: "en",
      adultConfirmed: true,
      decisions: [{ purpose: "recording", decision: "granted" }],
    };
    await consentRoute(
      new Request(`${AUTH_ORIGIN}/api/calls/${created.call.id}/consents`, {
        method: "POST",
        headers: {
          origin: AUTH_ORIGIN,
          cookie: host.cookie,
          "content-type": "application/json",
        },
        body: JSON.stringify(grant),
      }),
      { params: Promise.resolve({ id: created.call.id }) },
    );
    await maybeStartRecording(created.call.id);
    const [one] = await db
      .select()
      .from(calls)
      .where(eq(calls.id, created.call.id));
    expect(one?.recordingStatus).toBe("none");
  });

  test("3.19 recording starts only when someone presses start, both agreed and both are here", async () => {
    const host = await verifiedUser("press-host");
    const partner = await verifiedUser("press-partner");
    const stranger = await verifiedUser("press-stranger");
    const { call } = await createCall(host.user.id, {
      title: "Press start",
      kind: "sample",
      language: "en",
    });
    const joined = await acceptInvite(partner.user.id, call.inviteCode);
    const context = { params: Promise.resolve({ id: call.id }) };
    const post = (cookie: string, body?: unknown) =>
      new Request(`${AUTH_ORIGIN}/api/calls/${call.id}`, {
        method: "POST",
        headers: { origin: AUTH_ORIGIN, cookie, "content-type": "application/json" },
        body: JSON.stringify(body ?? {}),
      });
    const start = (cookie: string) => recordingRoute(post(cookie), context);
    const answer = (cookie: string, decision: string) =>
      consentRoute(
        post(cookie, {
          noticeVersion: "2027-01",
          noticeLocale: "en",
          adultConfirmed: true,
          decisions: [{ purpose: "recording", decision }],
        }),
        context,
      );
    const reason = async (response: Response) =>
      ((await response.json()) as { error: { reason: string } }).error.reason;
    const recordings = () =>
      db.select().from(serverRecordings).where(eq(serverRecordings.callId, call.id));
    connected = [call.participantId, joined.call.participantId];

    await answer(host.cookie, "granted");
    await answer(partner.cookie, "declined");
    expect(await reason(await start(host.cookie))).toBe("CONSENT_MISSING");
    await answer(partner.cookie, "granted");
    expect(await recordings()).toHaveLength(0);

    connected = [call.participantId];
    expect(await reason(await start(host.cookie))).toBe("PARTNER_ABSENT");
    expect((await start(stranger.cookie)).status).toBe(404);
    expect(await recordings()).toHaveLength(0);

    connected = [call.participantId, joined.call.participantId];
    const pressed = await Promise.all([start(partner.cookie), start(host.cookie)]);
    expect(pressed.map((response) => response.status)).toEqual([200, 200]);
    expect(await recordings()).toHaveLength(2);
  });
});
