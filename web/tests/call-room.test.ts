import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { AccessToken } from "livekit-server-sdk";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { POST as clientEventsRoute } from "@/app/api/calls/[id]/client-events/route";
import { POST as endCallRoute } from "@/app/api/calls/[id]/end/route";
import { POST as tokenRoute } from "@/app/api/calls/[id]/token/route";
import { POST as livekitWebhookRoute } from "@/app/api/webhooks/livekit/route";
import { recordPresence } from "@/server/calls/consent";
import {
  acceptInvite,
  createCall,
  getCallFor,
  getInvite,
} from "@/server/calls/service";
import { db } from "@/server/db";
import { callParticipants, calls, users, webhookEvents } from "@/server/db/schema";
import { runTickerOnce } from "@/server/jobs/ticker";
import {
  AUTH_ORIGIN,
  resetAuthTables,
  signUpAndVerify,
} from "./auth-helpers";

const LIVEKIT_KEY = "devkey";
const LIVEKIT_SECRET = "secret";

function uniqueEmail(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}@example.com`;
}

async function verifiedUser(prefix: string) {
  const email = uniqueEmail(prefix);
  const { cookie } = await signUpAndVerify(email);
  const [user] = await db.select().from(users).where(eq(users.email, email));
  if (!user || !cookie) throw new Error("verified user missing");
  return { user, cookie, email };
}

async function api(
  path: string,
  options: {
    method?: string;
    cookie?: string;
    body?: unknown;
    headers?: Record<string, string>;
    rawBody?: string;
  } = {},
): Promise<Response> {
  const headers = new Headers({ origin: AUTH_ORIGIN });
  if (options.cookie) headers.set("cookie", options.cookie);
  if (options.body !== undefined || options.rawBody !== undefined) {
    headers.set("content-type", "application/json");
  }
  if (options.headers) {
    for (const [key, value] of Object.entries(options.headers)) {
      headers.set(key, value);
    }
  }
  const request = new Request(`${AUTH_ORIGIN}${path}`, {
    method: options.method ?? "GET",
    headers,
    body:
      options.rawBody ??
      (options.body === undefined ? undefined : JSON.stringify(options.body)),
  });
  const tokenMatch = path.match(/^\/api\/calls\/([^/]+)\/token$/);
  if (tokenMatch) {
    return tokenRoute(request, {
      params: Promise.resolve({ id: tokenMatch[1]! }),
    });
  }
  const endMatch = path.match(/^\/api\/calls\/([^/]+)\/end$/);
  if (endMatch) {
    return endCallRoute(request, {
      params: Promise.resolve({ id: endMatch[1]! }),
    });
  }
  const eventsMatch = path.match(/^\/api\/calls\/([^/]+)\/client-events$/);
  if (eventsMatch) {
    return clientEventsRoute(request, {
      params: Promise.resolve({ id: eventsMatch[1]! }),
    });
  }
  if (path === "/api/webhooks/livekit") {
    return livekitWebhookRoute(request);
  }
  throw new Error(`no handler for ${path}`);
}

const validInput = {
  title: "Food in Delhi",
  kind: "sample" as const,
  language: "hinglish" as const,
};

async function pairedCall() {
  const host = await verifiedUser("room-host");
  const partner = await verifiedUser("room-partner");
  const created = await createCall(host.user.id, validInput);
  await acceptInvite(partner.user.id, created.call.inviteCode);
  const [call] = await db.select().from(calls).where(eq(calls.id, created.call.id));
  const people = await db
    .select()
    .from(callParticipants)
    .where(eq(callParticipants.callId, created.call.id));
  const hostSeat = people.find((person) => person.seat === "a");
  const partnerSeat = people.find((person) => person.seat === "b");
  if (!call || !hostSeat || !partnerSeat) throw new Error("call seats missing");
  return { host, partner, call, hostSeat, partnerSeat };
}

async function signWebhook(
  body: string,
  key = LIVEKIT_KEY,
  secret = LIVEKIT_SECRET,
): Promise<string> {
  const hash = createHash("sha256").update(body).digest("base64");
  const token = new AccessToken(key, secret);
  token.sha256 = hash;
  return token.toJwt();
}

async function postWebhook(
  payload: Record<string, unknown>,
  options: { key?: string; secret?: string; auth?: string } = {},
): Promise<Response> {
  const body = JSON.stringify(payload);
  const auth =
    options.auth ??
    (await signWebhook(body, options.key ?? LIVEKIT_KEY, options.secret ?? LIVEKIT_SECRET));
  return api("/api/webhooks/livekit", {
    method: "POST",
    rawBody: body,
    headers: {
      authorization: auth,
      "content-type": "application/webhook+json",
    },
  });
}

function decodeJwt(token: string): Record<string, unknown> {
  const payload = token.split(".")[1];
  if (!payload) throw new Error("jwt payload missing");
  return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Record<
    string,
    unknown
  >;
}

describe("call room", () => {
  beforeEach(async () => {
    await resetAuthTables();
  });

  afterAll(async () => {
    await db.$client.end();
  });

  test("2.8 a call started 60 minutes ago is ended by the ticker", async () => {
    const { host, call, hostSeat, partnerSeat } = await pairedCall();
    const joinedAt = Math.floor(Date.now() / 1000) - 61 * 60;
    expect(
      (
        await postWebhook({
          event: "participant_joined",
          id: crypto.randomUUID(),
          createdAt: joinedAt,
          room: { name: call.roomName },
          participant: { identity: hostSeat.id },
        })
      ).ok,
    ).toBe(true);
    expect(
      (
        await postWebhook({
          event: "participant_joined",
          id: crypto.randomUUID(),
          createdAt: joinedAt + 1,
          room: { name: call.roomName },
          participant: { identity: partnerSeat.id },
        })
      ).ok,
    ).toBe(true);

    await db
      .update(calls)
      .set({ startedAt: new Date(Date.now() - 61 * 60 * 1000) })
      .where(eq(calls.id, call.id));

    const before = Date.now();
    await runTickerOnce();
    expect(Date.now() - before).toBeLessThan(30_000);

    const view = await getCallFor(host.user.id, call.id);
    expect(view?.status).toBe("ended");
    const [row] = await db.select().from(calls).where(eq(calls.id, call.id));
    expect(row?.endReason).toBe("time_limit");
    expect(row?.endedAt).toBeTruthy();
  });

  test("2.10 both leaving ends a recorded call; with nothing recorded the link still works", async () => {
    const { host, call, hostSeat, partnerSeat } = await pairedCall();
    const now = Math.floor(Date.now() / 1000);
    await postWebhook({
      event: "participant_joined",
      id: crypto.randomUUID(),
      createdAt: now - 180,
      room: { name: call.roomName },
      participant: { identity: hostSeat.id },
    });
    await postWebhook({
      event: "participant_joined",
      id: crypto.randomUUID(),
      createdAt: now - 179,
      room: { name: call.roomName },
      participant: { identity: partnerSeat.id },
    });
    await postWebhook({
      event: "participant_left",
      id: crypto.randomUUID(),
      createdAt: now - 10,
      room: { name: call.roomName },
      participant: { identity: hostSeat.id },
    });
    await postWebhook({
      event: "participant_left",
      id: crypto.randomUUID(),
      createdAt: now - 9,
      room: { name: call.roomName },
      participant: { identity: partnerSeat.id },
    });

    await postWebhook({
      event: "room_finished",
      id: crypto.randomUUID(),
      createdAt: now - 5,
      room: { name: call.roomName },
    });
    await runTickerOnce();
    expect((await getCallFor(host.user.id, call.id))?.status).toBe("live");

    const leftAt = new Date(Date.now() - 2 * 60 * 1000 - 1000);
    await db
      .update(callParticipants)
      .set({ lastLeftAt: leftAt })
      .where(eq(callParticipants.callId, call.id));


    await runTickerOnce();
    expect((await getCallFor(host.user.id, call.id))?.status).toBe("open");

    await db
      .update(calls)
      .set({ status: "live", recordingStatus: "recording" })
      .where(eq(calls.id, call.id));
    await runTickerOnce();
    const view = await getCallFor(host.user.id, call.id);
    expect(view?.status).toBe("ended");
    const [row] = await db.select().from(calls).where(eq(calls.id, call.id));
    expect(row?.endReason).toBe("both_left");
  });

  test("1.21 the host waiting alone in the call never closes the invite", async () => {
    const host = await verifiedUser("early-host");
    const partner = await verifiedUser("late-partner");
    const { call: view } = await createCall(host.user.id, validInput);
    const [call] = await db.select().from(calls).where(eq(calls.id, view.id));
    const now = Math.floor(Date.now() / 1000);
    const hook = (event: string, createdAt: number, identity?: string) =>
      postWebhook({
        event,
        id: crypto.randomUUID(),
        createdAt,
        room: { name: call!.roomName },
        ...(identity ? { participant: { identity } } : {}),
      });

    await hook("participant_joined", now - 60, view.participantId);
    await hook("participant_left", now - 30, view.participantId);
    await hook("room_finished", now - 10);
    await hook("participant_joined", now - 5, view.participantId);
    expect((await getCallFor(host.user.id, view.id))?.status).toBe("open");

    // Calls already marked live by an earlier version accept the partner too.
    await db.update(calls).set({ status: "live" }).where(eq(calls.id, view.id));
    expect((await getInvite(view.inviteCode))?.seatFree).toBe(true);
    await db.update(calls).set({ status: "open" }).where(eq(calls.id, view.id));

    const joined = await acceptInvite(partner.user.id, view.inviteCode);
    // The lobby reports presence right up to the join, in the same second.
    await recordPresence(partner.user.id, view.id);
    await hook("participant_joined", now, joined.call.participantId);
    expect((await getCallFor(host.user.id, view.id))?.status).toBe("live");
    const presence = await recordPresence(host.user.id, view.id);
    expect(presence.partnerHere).toBe(true);
  });

  test("2.11 webhook with a bad signature is refused; a repeat is ignored; state never goes back", async () => {
    const { host, call, hostSeat, partnerSeat } = await pairedCall();
    const now = Math.floor(Date.now() / 1000);
    const joinHost = {
      event: "participant_joined",
      id: "evt-join-host",
      createdAt: now,
      room: { name: call.roomName },
      participant: { identity: hostSeat.id },
    };

    const bad = await postWebhook(joinHost, { auth: "not-a-valid-token" });
    expect(bad.status).toBeGreaterThanOrEqual(400);
    expect((await getCallFor(host.user.id, call.id))?.status).toBe("open");

    const first = await postWebhook(joinHost);
    expect(first.ok).toBe(true);
    expect((await getCallFor(host.user.id, call.id))?.status).toBe("open");

    const second = await postWebhook(joinHost);
    expect(second.ok).toBe(true);
    const stored = await db.select().from(webhookEvents);
    expect(stored.filter((row) => row.eventId === "evt-join-host")).toHaveLength(1);

    await postWebhook({
      event: "participant_joined",
      id: "evt-join-partner",
      createdAt: now + 1,
      room: { name: call.roomName },
      participant: { identity: partnerSeat.id },
    });
    await postWebhook({
      event: "participant_left",
      id: "evt-leave-host",
      createdAt: now + 2,
      room: { name: call.roomName },
      participant: { identity: hostSeat.id },
    });
    await postWebhook({
      event: "participant_joined",
      id: "evt-rejoin-host",
      createdAt: now + 3,
      room: { name: call.roomName },
      participant: { identity: hostSeat.id },
    });

    const staleLeave = await postWebhook({
      event: "participant_left",
      id: "evt-stale-leave-host",
      createdAt: now + 2,
      room: { name: call.roomName },
      participant: { identity: hostSeat.id },
    });
    expect(staleLeave.ok).toBe(true);
    const [hostAfterStale] = await db
      .select()
      .from(callParticipants)
      .where(eq(callParticipants.id, hostSeat.id));
    expect(hostAfterStale?.lastLeftAt).toBeNull();
    expect((await getCallFor(host.user.id, call.id))?.status).toBe("live");

    const ended = await api(`/api/calls/${call.id}/end`, {
      method: "POST",
      cookie: host.cookie,
    });
    expect(ended.ok).toBe(true);
    expect((await getCallFor(host.user.id, call.id))?.status).toBe("ended");

    const lateJoin = await postWebhook({
      event: "participant_joined",
      id: "evt-late-join",
      createdAt: now + 10,
      room: { name: call.roomName },
      participant: { identity: hostSeat.id },
    });
    expect(lateJoin.ok).toBe(true);
    expect((await getCallFor(host.user.id, call.id))?.status).toBe("ended");
  });

  test("room token uses the participant id, one room, five minutes, and no data publish", async () => {
    const { host, call, hostSeat } = await pairedCall();
    const response = await api(`/api/calls/${call.id}/token`, {
      method: "POST",
      cookie: host.cookie,
      body: {
        captureMode: "studio",
        clientInfo: {
          browser: "chrome",
          os: "macos",
          sampleRate: 48000,
          bluetoothSuspected: false,
        },
      },
    });
    expect(response.ok).toBe(true);
    const body = (await response.json()) as {
      serverUrl: string;
      token: string;
      expiresInMs: number;
    };
    expect(body.serverUrl).toBe("ws://127.0.0.1:7880");
    expect(body.expiresInMs).toBe(300_000);
    const claims = decodeJwt(body.token);
    expect(claims.sub).toBe(hostSeat.id);
    const video = claims.video as {
      room?: string;
      roomJoin?: boolean;
      canPublishData?: boolean;
    };
    expect(video.room).toBe(call.roomName);
    expect(video.roomJoin).toBe(true);
    expect(video.canPublishData).toBe(false);
    const exp = Number(claims.exp);
    const nbf = Number(claims.nbf ?? claims.iat);
    expect(exp - nbf).toBeGreaterThanOrEqual(299);
    expect(exp - nbf).toBeLessThanOrEqual(301);
  });
});
