import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, test } from "vitest";
import { POST as consentRoute } from "@/app/api/calls/[id]/consents/route";
import { POST as presenceRoute } from "@/app/api/calls/[id]/presence/route";
import { bothAgreed } from "@/server/calls/consent";
import { acceptInvite, createCall } from "@/server/calls/service";
import { db } from "@/server/db";
import { callParticipants, consents, users } from "@/server/db/schema";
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
  return { user, cookie };
}

async function api(
  path: string,
  options: { cookie?: string; body?: unknown } = {},
): Promise<Response> {
  const headers = new Headers({ origin: AUTH_ORIGIN });
  if (options.cookie) headers.set("cookie", options.cookie);
  if (options.body !== undefined) headers.set("content-type", "application/json");
  const request = new Request(`${AUTH_ORIGIN}${path}`, {
    method: "POST",
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const consentMatch = path.match(/^\/api\/calls\/([^/]+)\/consents$/);
  if (consentMatch) {
    return consentRoute(request, {
      params: Promise.resolve({ id: consentMatch[1]! }),
    });
  }
  const presenceMatch = path.match(/^\/api\/calls\/([^/]+)\/presence$/);
  if (presenceMatch) {
    return presenceRoute(request, {
      params: Promise.resolve({ id: presenceMatch[1]! }),
    });
  }
  throw new Error(`no handler for ${path}`);
}

describe("consent and presence", () => {
  beforeEach(async () => {
    await resetAuthTables();
  });

  test("3.3 recording stays off until both people agree", async () => {
    const host = await verifiedUser("consent-host");
    const partner = await verifiedUser("consent-partner");
    const created = await createCall(host.user.id, {
      title: "Consent check",
      kind: "sample",
      language: "hinglish",
    });
    await acceptInvite(partner.user.id, created.call.inviteCode);

    const grant = {
      noticeVersion: "2027-01",
      noticeLocale: "en",
      adultConfirmed: true,
      decisions: [
        { purpose: "recording", decision: "granted" },
        { purpose: "ai_training", decision: "declined" },
      ],
    };

    const hostOnly = await api(`/api/calls/${created.call.id}/consents`, {
      cookie: host.cookie,
      body: grant,
    });
    expect(hostOnly.status).toBe(200);
    expect(await bothAgreed(created.call.id)).toBe(false);

    const partnerGrant = await api(`/api/calls/${created.call.id}/consents`, {
      cookie: partner.cookie,
      body: grant,
    });
    expect(partnerGrant.status).toBe(200);
    expect(await bothAgreed(created.call.id)).toBe(true);
  });

  test("3.2 recording cannot be granted without confirming 18 or older", async () => {
    const host = await verifiedUser("adult-host");
    const created = await createCall(host.user.id, {
      title: "Adult check",
      kind: "interview",
      language: "en",
    });
    const response = await api(`/api/calls/${created.call.id}/consents`, {
      cookie: host.cookie,
      body: {
        noticeVersion: "2027-01",
        noticeLocale: "en",
        adultConfirmed: false,
        decisions: [{ purpose: "recording", decision: "granted" }],
      },
    });
    expect(response.status).toBe(400);
    const rows = await db.select().from(consents);
    expect(rows).toHaveLength(0);
  });

  test("3.1 stores notice version, language and time", async () => {
    const host = await verifiedUser("notice-host");
    const created = await createCall(host.user.id, {
      title: "Notice check",
      kind: "sample",
      language: "hi",
    });
    const response = await api(`/api/calls/${created.call.id}/consents`, {
      cookie: host.cookie,
      body: {
        noticeVersion: "2027-01",
        noticeLocale: "hi",
        adultConfirmed: true,
        decisions: [
          { purpose: "recording", decision: "granted" },
          { purpose: "ai_training", decision: "declined" },
        ],
      },
    });
    expect(response.status).toBe(200);
    const [person] = await db
      .select()
      .from(callParticipants)
      .where(eq(callParticipants.userId, host.user.id));
    const rows = await db
      .select()
      .from(consents)
      .where(eq(consents.participantId, person!.id));
    expect(rows).toHaveLength(2);
    expect(rows[0]?.noticeVersion).toBe("2027-01");
    expect(rows[0]?.noticeLocale).toBe("hi");
    expect(rows[0]?.decidedAt).toBeInstanceOf(Date);
  });

  test("2.17 presence reports the partner in the lobby", async () => {
    const host = await verifiedUser("presence-host");
    const partner = await verifiedUser("presence-partner");
    const created = await createCall(host.user.id, {
      title: "Presence check",
      kind: "sample",
      language: "en",
    });
    await acceptInvite(partner.user.id, created.call.inviteCode);

    const before = await api(`/api/calls/${created.call.id}/presence`, {
      cookie: host.cookie,
    });
    expect(before.status).toBe(200);
    expect(await before.json()).toMatchObject({ partnerHere: false });

    const partnerPing = await api(`/api/calls/${created.call.id}/presence`, {
      cookie: partner.cookie,
    });
    expect(partnerPing.status).toBe(200);

    const after = await api(`/api/calls/${created.call.id}/presence`, {
      cookie: host.cookie,
    });
    expect(await after.json()).toMatchObject({ partnerHere: true });
  });

  test("1.11 a stranger cannot save consent", async () => {
    const host = await verifiedUser("consent-owner");
    const stranger = await verifiedUser("consent-stranger");
    const created = await createCall(host.user.id, {
      title: "Private consent",
      kind: "sample",
      language: "en",
    });
    const response = await api(`/api/calls/${created.call.id}/consents`, {
      cookie: stranger.cookie,
      body: {
        noticeVersion: "2027-01",
        noticeLocale: "en",
        adultConfirmed: true,
        decisions: [{ purpose: "recording", decision: "granted" }],
      },
    });
    expect(response.status).toBe(404);
  });
});
