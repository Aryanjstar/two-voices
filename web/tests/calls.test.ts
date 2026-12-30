import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { GET as getCallRoute } from "@/app/api/calls/[id]/route";
import { POST as cancelCallRoute } from "@/app/api/calls/[id]/cancel/route";
import { POST as clientEventsRoute } from "@/app/api/calls/[id]/client-events/route";
import { POST as endCallRoute } from "@/app/api/calls/[id]/end/route";
import { POST as inviteEmailRoute } from "@/app/api/calls/[id]/invite-email/route";
import { POST as tokenRoute } from "@/app/api/calls/[id]/token/route";
import { GET as listCallsRoute, POST as createCallRoute } from "@/app/api/calls/route";
import { POST as acceptInviteRoute } from "@/app/api/invites/[code]/accept/route";
import { GET as getInviteRoute } from "@/app/api/invites/[code]/route";
import {
  acceptInvite,
  createCall,
  getCallFor,
} from "@/server/calls/service";
import { inviteEmailContent } from "@/server/email";
import { mailbox } from "@/server/mailbox";
import { db } from "@/server/db";
import { callParticipants, calls, users } from "@/server/db/schema";
import {
  AUTH_ORIGIN,
  resetAuthTables,
  signUpAndVerify,
} from "./auth-helpers";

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
  } = {},
): Promise<Response> {
  const headers = new Headers({ origin: AUTH_ORIGIN });
  if (options.cookie) headers.set("cookie", options.cookie);
  if (options.body !== undefined) headers.set("content-type", "application/json");
  const request = new Request(`${AUTH_ORIGIN}${path}`, {
    method: options.method ?? "GET",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  if (path === "/api/calls" && (options.method ?? "GET") === "GET") {
    return listCallsRoute(request);
  }
  if (path === "/api/calls" && options.method === "POST") {
    return createCallRoute(request);
  }
  const callMatch = path.match(/^\/api\/calls\/([^/]+)$/);
  if (callMatch) {
    return getCallRoute(request, {
      params: Promise.resolve({ id: callMatch[1]! }),
    });
  }
  const cancelMatch = path.match(/^\/api\/calls\/([^/]+)\/cancel$/);
  if (cancelMatch) {
    return cancelCallRoute(request, {
      params: Promise.resolve({ id: cancelMatch[1]! }),
    });
  }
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
  const inviteMatch = path.match(/^\/api\/invites\/([^/]+)$/);
  if (inviteMatch) {
    return getInviteRoute(request, {
      params: Promise.resolve({ code: inviteMatch[1]! }),
    });
  }
  const acceptMatch = path.match(/^\/api\/invites\/([^/]+)\/accept$/);
  if (acceptMatch) {
    return acceptInviteRoute(request, {
      params: Promise.resolve({ code: acceptMatch[1]! }),
    });
  }
  throw new Error(`no handler for ${path}`);
}

const validInput = {
  title: "Food in Delhi",
  kind: "sample" as const,
  language: "hinglish" as const,
  topic: "Street food",
  keyWords: ["Chandni Chowk"],
};

describe("calls", () => {
  beforeEach(async () => {
    await resetAuthTables();
  });

  afterAll(async () => {
    await db.$client.end();
  });

  test("1.7 only valid titles, key words and Hindi titles are saved", async () => {
    const host = await verifiedUser("title");

    await expect(
      createCall(host.user.id, { ...validInput, title: "" }),
    ).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(
      createCall(host.user.id, { ...validInput, title: "x".repeat(121) }),
    ).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(
      createCall(host.user.id, {
        ...validInput,
        keyWords: Array.from({ length: 51 }, (_, i) => `word${i}`),
      }),
    ).rejects.toMatchObject({ code: "VALIDATION" });

    const one = await createCall(host.user.id, { ...validInput, title: "A" });
    const max = await createCall(host.user.id, {
      ...validInput,
      title: "x".repeat(120),
    });
    const hindi = await createCall(host.user.id, {
      ...validInput,
      title: "पहली नौकरी",
      language: "hi",
    });

    expect(one.call.title).toBe("A");
    expect(max.call.title).toHaveLength(120);
    expect(hindi.call.title).toBe("पहली नौकरी");

    const saved = await db.select().from(calls);
    expect(saved.map((row) => row.title).sort()).toEqual(
      ["A", "x".repeat(120), "पहली नौकरी"].sort(),
    );
  });

  test("1.8 two people taking seat B at once always leave one CALL_FULL", async () => {
    const first = await verifiedUser("race-b1");
    const second = await verifiedUser("race-b2");
    for (let i = 0; i < 50; i += 1) {
      const hostId = crypto.randomUUID();
      await db.insert(users).values({
        id: hostId,
        name: "Race Host",
        email: uniqueEmail(`race-host-${i}`),
        emailVerified: true,
      });
      const created = await createCall(hostId, {
        ...validInput,
        title: `Race ${i + 1}`,
      });

      const results = await Promise.allSettled([
        acceptInvite(first.user.id, created.call.inviteCode),
        acceptInvite(second.user.id, created.call.inviteCode),
      ]);

      const wins = results.filter((result) => result.status === "fulfilled");
      const losses = results.filter((result) => result.status === "rejected");
      expect(wins).toHaveLength(1);
      expect(losses).toHaveLength(1);
      expect(losses[0]).toMatchObject({
        status: "rejected",
        reason: { reason: "CALL_FULL" },
      });

      const seats = await db
        .select()
        .from(callParticipants)
        .where(eq(callParticipants.callId, created.call.id));
      expect(seats).toHaveLength(2);
      expect(seats.filter((seat) => seat.seat === "b")).toHaveLength(1);
    }
  }, 120_000);

  test("1.9 expired, cancelled and invented invite codes take no seat", async () => {
    const host = await verifiedUser("codes-host");
    const guest = await verifiedUser("codes-guest");

    const expired = await createCall(host.user.id, validInput);
    await db
      .update(calls)
      .set({ inviteExpiresAt: new Date(Date.now() - 1000) })
      .where(eq(calls.id, expired.call.id));

    const cancelled = await createCall(host.user.id, {
      ...validInput,
      title: "Cancelled talk",
    });
    const cancelResponse = await api(`/api/calls/${cancelled.call.id}/cancel`, {
      method: "POST",
      cookie: host.cookie,
    });
    expect(cancelResponse.ok).toBe(true);

    const expiredAccept = await api(
      `/api/invites/${expired.call.inviteCode}/accept`,
      { method: "POST", cookie: guest.cookie },
    );
    const cancelledAccept = await api(
      `/api/invites/${cancelled.call.inviteCode}/accept`,
      { method: "POST", cookie: guest.cookie },
    );
    const inventedAccept = await api("/api/invites/not-a-real-code/accept", {
      method: "POST",
      cookie: guest.cookie,
    });

    expect(expiredAccept.status).toBe(410);
    expect(cancelledAccept.status).toBeGreaterThanOrEqual(400);
    expect(inventedAccept.status).toBe(404);

    const expiredBody = (await expiredAccept.json()) as {
      error: { message: string };
    };
    const cancelledBody = (await cancelledAccept.json()) as {
      error: { message: string };
    };
    const inventedBody = (await inventedAccept.json()) as {
      error: { message: string };
    };
    expect(expiredBody.error.message.length).toBeGreaterThan(0);
    expect(cancelledBody.error.message.length).toBeGreaterThan(0);
    expect(inventedBody.error.message.length).toBeGreaterThan(0);

    const seats = await db.select().from(callParticipants);
    expect(seats.filter((seat) => seat.userId === guest.user.id)).toHaveLength(0);
  });

  test("1.11 a stranger gets 404 on every /calls/:id route", async () => {
    const host = await verifiedUser("owner");
    const stranger = await verifiedUser("stranger");
    const created = await createCall(host.user.id, validInput);

    const getResponse = await api(`/api/calls/${created.call.id}`, {
      cookie: stranger.cookie,
    });
    const cancelResponse = await api(`/api/calls/${created.call.id}/cancel`, {
      method: "POST",
      cookie: stranger.cookie,
    });
    const tokenResponse = await api(`/api/calls/${created.call.id}/token`, {
      method: "POST",
      cookie: stranger.cookie,
      body: { captureMode: "studio" },
    });
    const endResponse = await api(`/api/calls/${created.call.id}/end`, {
      method: "POST",
      cookie: stranger.cookie,
    });
    const eventsResponse = await api(
      `/api/calls/${created.call.id}/client-events`,
      {
        method: "POST",
        cookie: stranger.cookie,
        body: { events: [{ type: "network_quality", rttMs: 80 }] },
      },
    );

    expect(getResponse.status).toBe(404);
    expect(cancelResponse.status).toBe(404);
    expect(tokenResponse.status).toBe(404);
    expect(endResponse.status).toBe(404);
    expect(eventsResponse.status).toBe(404);
    expect(await getCallFor(stranger.user.id, created.call.id)).toBeNull();
  });

  test("1.14 partner opening the same invite again stays in the same seat", async () => {
    const host = await verifiedUser("again-host");
    const partner = await verifiedUser("again-partner");
    const created = await createCall(host.user.id, validInput);

    const first = await acceptInvite(partner.user.id, created.call.inviteCode);
    const second = await acceptInvite(partner.user.id, created.call.inviteCode);
    const hostAgain = await acceptInvite(host.user.id, created.call.inviteCode);

    expect(first.call.id).toBe(created.call.id);
    expect(second.call.id).toBe(created.call.id);
    expect(hostAgain.call.id).toBe(created.call.id);
    expect(second.call.seat).toBe("b");

    const seats = await db
      .select()
      .from(callParticipants)
      .where(eq(callParticipants.callId, created.call.id));
    expect(seats).toHaveLength(2);
  });

  test("1.15 an accepted call that never started expires after 7 days", async () => {
    const host = await verifiedUser("expire-host");
    const partner = await verifiedUser("expire-partner");
    const created = await createCall(host.user.id, validInput);
    await acceptInvite(partner.user.id, created.call.inviteCode);

    await db
      .update(calls)
      .set({ inviteExpiresAt: new Date(Date.now() - 1000) })
      .where(eq(calls.id, created.call.id));

    const hostView = await getCallFor(host.user.id, created.call.id);
    const partnerView = await getCallFor(partner.user.id, created.call.id);
    expect(hostView?.status).toBe("expired");
    expect(partnerView?.status).toBe("expired");

    await expect(
      acceptInvite(host.user.id, created.call.inviteCode),
    ).rejects.toMatchObject({ reason: "INVITE_EXPIRED" });
    await expect(
      acceptInvite(partner.user.id, created.call.inviteCode),
    ).rejects.toMatchObject({ reason: "INVITE_EXPIRED" });
  });

  test("1.16 host and partner see the call on the list; a stranger does not", async () => {
    const host = await verifiedUser("list-host");
    const partner = await verifiedUser("list-partner");
    const stranger = await verifiedUser("list-stranger");
    const created = await createCall(host.user.id, validInput);
    await acceptInvite(partner.user.id, created.call.inviteCode);

    const hostList = await api("/api/calls", { cookie: host.cookie });
    const partnerList = await api("/api/calls", { cookie: partner.cookie });
    const strangerList = await api("/api/calls", { cookie: stranger.cookie });

    const hostBody = (await hostList.json()) as { calls: { id: string }[] };
    const partnerBody = (await partnerList.json()) as { calls: { id: string }[] };
    const strangerBody = (await strangerList.json()) as {
      calls: { id: string }[];
    };

    expect(hostBody.calls.map((call) => call.id)).toContain(created.call.id);
    expect(partnerBody.calls.map((call) => call.id)).toContain(created.call.id);
    expect(strangerBody.calls.map((call) => call.id)).not.toContain(
      created.call.id,
    );
  });

  test("1.20 only the host can email the invite, within limits", async () => {
    const host = await verifiedUser("mail-host");
    const partner = await verifiedUser("mail-partner");
    const stranger = await verifiedUser("mail-stranger");
    const { call } = await createCall(host.user.id, validInput);
    const send = (cookie: string, email: unknown, origin = AUTH_ORIGIN) =>
      inviteEmailRoute(
        new Request(`${AUTH_ORIGIN}/api/calls/${call.id}/invite-email`, {
          method: "POST",
          headers: { cookie, origin, "content-type": "application/json" },
          body: JSON.stringify({ email }),
        }),
        { params: Promise.resolve({ id: call.id }) },
      );
    mailbox.length = 0;

    expect((await send(host.cookie, " Kabir@Example.com ")).status).toBe(200);
    expect(mailbox).toEqual([
      { kind: "invite", url: call.inviteUrl, to: "kabir@example.com" },
    ]);

    expect((await send("", "a@example.com")).status).toBe(401);
    expect((await send(stranger.cookie, "a@example.com")).status).toBe(404);
    expect(
      (await send(host.cookie, "a@example.com", "https://evil.example")).status,
    ).toBe(403);
    for (const bad of ["", "nope", "a@b.com,c@d.com", ["a@b.com"], null]) {
      expect((await send(host.cookie, bad)).status).toBe(400);
    }
    expect(mailbox).toHaveLength(1);

    for (let i = 0; i < 4; i += 1) {
      expect((await send(host.cookie, "kabir@example.com")).status).toBe(200);
    }
    expect((await send(host.cookie, "kabir@example.com")).status).toBe(429);
    for (let i = 0; i < 5; i += 1) {
      expect((await send(host.cookie, `p${i}@example.com`)).status).toBe(200);
    }
    expect((await send(host.cookie, "p9@example.com")).status).toBe(429);

    await acceptInvite(partner.user.id, call.inviteCode);
    expect((await send(partner.cookie, "a@example.com")).status).toBe(403);
    expect((await send(host.cookie, "a@example.com")).status).toBe(409);
    expect(mailbox).toHaveLength(10);
  });

  test("1.20 names and titles cannot add HTML or lines to the email", () => {
    const mail = inviteEmailContent({
      to: "kabir@example.com",
      url: "https://talk.example/j/abc",
      hostName: "Asha\r\nBcc: x@example.com <b>",
      title: '<a href="https://evil.example">Win</a>',
      language: "Hinglish",
      expires: "6 January",
    });
    expect(mail.subject).not.toMatch(/[\r\n]/);
    expect(mail.html).not.toContain("<b>");
    expect(mail.html).not.toContain('href="https://evil.example"');
    expect(mail.html).toContain('href="https://talk.example/j/abc"');
  });
});
