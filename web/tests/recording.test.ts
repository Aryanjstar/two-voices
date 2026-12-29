import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, test } from "vitest";
import { POST as consentRoute } from "@/app/api/calls/[id]/consents/route";
import { acceptInvite, createCall } from "@/server/calls/service";
import { db } from "@/server/db";
import { calls, users } from "@/server/db/schema";
import { maybeStartRecording } from "@/server/recording/service";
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
});
