import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, test, vi } from "vitest";

vi.hoisted(() => {
  process.env.GOOGLE_CLIENT_ID = "test-client";
  process.env.GOOGLE_CLIENT_SECRET = "test-value";
});

import { auth } from "@/server/auth";
import { acceptInvite, createCall } from "@/server/calls/service";
import { db } from "@/server/db";
import { users } from "@/server/db/schema";
import { signInPath } from "@/ui/safe-next";
import { AUTH_ORIGIN, resetAuthTables, signUpAndVerify } from "./auth-helpers";

function idToken(email: string): string {
  const part = (value: unknown) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  return [
    part({ alg: "none" }),
    part({
      iss: "https://accounts.google.com",
      aud: "test-client",
      sub: `google-${email}`,
      email,
      email_verified: true,
      name: "Kabir Shah",
      iat: now,
      exp: now + 3600,
    }),
    "x",
  ].join(".");
}

/** Everything but Google's own page: start, come back with a code, land. */
async function googleSignIn(email: string, nextPath: string) {
  const start = await auth.handler(
    new Request(`${AUTH_ORIGIN}/api/auth/sign-in/social`, {
      method: "POST",
      headers: { origin: AUTH_ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({
        provider: "google",
        callbackURL: nextPath,
        errorCallbackURL: signInPath(nextPath),
      }),
    }),
  );
  expect(start.status).toBe(200);
  const { url } = (await start.json()) as { url: string };
  const state = new URL(url).searchParams.get("state");
  const cookie = start.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");

  const realFetch = globalThis.fetch;
  const google = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async (input, init) => {
      const target = input instanceof Request ? input.url : String(input);
      if (target.startsWith("https://oauth2.googleapis.com/token")) {
        return Response.json({
          access_token: "test",
          token_type: "Bearer",
          expires_in: 3600,
          id_token: idToken(email),
        });
      }
      return realFetch(input, init);
    });
  try {
    return await auth.handler(
      new Request(
        `${AUTH_ORIGIN}/api/auth/callback/google?code=test&state=${encodeURIComponent(state!)}`,
        { headers: { cookie } },
      ),
    );
  } finally {
    google.mockRestore();
  }
}

describe("Google sign-in from an invite", () => {
  beforeEach(async () => {
    await resetAuthTables();
  });

  async function inviteFromHost() {
    const email = `google-host-${crypto.randomUUID()}@example.com`;
    await signUpAndVerify(email);
    const [host] = await db.select().from(users).where(eq(users.email, email));
    const { call } = await createCall(host!.id, {
      title: "Weekend plans",
      kind: "sample",
      language: "en",
    });
    return call.inviteCode;
  }

  test("1.23 a new Google partner returns to the invite and can take the seat", async () => {
    const code = await inviteFromHost();
    const email = `google-partner-${crypto.randomUUID()}@example.com`;
    const back = await googleSignIn(email, `/j/${code}?welcome=1`);
    expect(back.status).toBe(302);
    const to = new URL(back.headers.get("location")!, AUTH_ORIGIN);
    expect(to.pathname + to.search).toBe(`/j/${code}?welcome=1`);
    expect(back.headers.getSetCookie().join()).toContain("session_token");

    const [partner] = await db.select().from(users).where(eq(users.email, email));
    expect(partner?.emailVerified).toBe(true);
    const joined = await acceptInvite(partner!.id, code);
    expect(joined.call.seat).toBe("b");
  });

  test("1.23 when Google cannot be used, the sign-in page still remembers the invite", async () => {
    const code = await inviteFromHost();
    const email = `has-password-${crypto.randomUUID()}@example.com`;
    await signUpAndVerify(email);
    const back = await googleSignIn(email, `/j/${code}?welcome=1`);
    const to = new URL(back.headers.get("location")!, AUTH_ORIGIN);
    expect(to.pathname).toBe("/sign-in");
    expect(to.searchParams.get("next")).toBe(`/j/${code}?welcome=1`);
    expect(to.searchParams.get("error")).toBe("account_not_linked");
  });
});
