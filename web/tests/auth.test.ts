import { spawn } from "node:child_process";
import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, test } from "vitest";
import { db } from "@/server/db";
import { auth, requireVerifiedUser } from "@/server/auth";
import {
  AUTH_ORIGIN,
  VALID_PASSWORD,
  accounts,
  authRequest,
  cookieHeader,
  lastMailUrl,
  resetAuthTables,
  signUpAndVerify,
  users,
} from "./auth-helpers";

function uniqueEmail(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}@example.com`;
}

async function startCopy(): Promise<{
  port: number;
  stop: () => Promise<void>;
}> {
  const child = spawn(
    "npx",
    ["tsx", "tests/auth-copy.ts", "0"],
    {
      cwd: process.cwd(),
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  const port = await new Promise<number>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("copy did not start")), 20000);
    child.stdout?.on("data", (chunk: Buffer) => {
      const match = chunk.toString().match(/READY (\d+)/);
      if (match) {
        clearTimeout(timer);
        resolve(Number(match[1]));
      }
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`copy exited ${code}`));
    });
  });
  return {
    port,
    stop: () =>
      new Promise((resolve) => {
        child.once("exit", () => resolve());
        child.kill("SIGTERM");
      }),
  };
}

async function postCopy(
  port: number,
  path: string,
  body: unknown,
  ip: string,
): Promise<Response> {
  return fetch(`http://127.0.0.1:${port}/api/auth${path}`, {
    method: "POST",
    headers: {
      origin: AUTH_ORIGIN,
      "content-type": "application/json",
      "x-forwarded-for": ip,
    },
    body: JSON.stringify(body),
  });
}

describe("sign-in", () => {
  beforeEach(async () => {
    await resetAuthTables();
  });

  afterAll(async () => {
    await db.$client.end();
  });

  test("1.2 Google sign-in with an email that already has a password account is not linked", async () => {
    const email = uniqueEmail("linked");
    await signUpAndVerify(email);
    const { handleOAuthUserInfo } = await import("better-auth/oauth2");
    const { auth } = await import("@/server/auth");
    const context = await auth.$context;
    const result = await handleOAuthUserInfo(
      { context } as never,
      {
        userInfo: {
          id: "google-user-1",
          email,
          emailVerified: true,
          name: "Test Person",
        },
        account: {
          providerId: "google",
          accountId: "google-user-1",
        },
      },
    );
    expect(result.error).toBe("account not linked");
    const googleRows = await db
      .select()
      .from(accounts)
      .where(eq(accounts.providerId, "google"));
    expect(googleRows).toHaveLength(0);
  });

  test("1.5 unverified user is refused with EMAIL_NOT_VERIFIED", async () => {
    const email = uniqueEmail("unverified");
    const { cookie } = await signUpAndVerify(email);
    await db
      .update(users)
      .set({ emailVerified: false })
      .where(eq(users.email, email));
    await expect(
      requireVerifiedUser(
        new Request(`${AUTH_ORIGIN}/api/calls`, {
          headers: cookie ? { cookie } : {},
        }),
      ),
    ).rejects.toMatchObject({ reason: "EMAIL_NOT_VERIFIED" });
  });

  test("1.6 reset for a known and an unknown email returns the same reply", async () => {
    const known = uniqueEmail("known");
    await signUpAndVerify(known);
    const knownReset = await authRequest("/request-password-reset", {
      body: { email: known, redirectTo: "/reset" },
    });
    const unknownReset = await authRequest("/request-password-reset", {
      body: { email: uniqueEmail("missing"), redirectTo: "/reset" },
    });
    expect(knownReset.status).toBe(unknownReset.status);
    expect(await knownReset.json()).toEqual(await unknownReset.json());
  });

  test("1.12 only valid passwords are accepted on sign-up, reset and change", async () => {
    const weak = [
      "Short-1!ab",
      `Aa1!${"x".repeat(125)}`,
      "VALID-PASS1!",
      "valid-pass1!",
      "Valid-Pass!!",
      "ValidPass12",
      "Password123!",
    ];

    for (const password of weak) {
      const response = await authRequest("/sign-up/email", {
        body: {
          name: "Test Person",
          email: uniqueEmail("weak"),
          password,
        },
      });
      expect(response.status).toBeGreaterThanOrEqual(400);
    }

    const email = uniqueEmail("strong");
    const created = await authRequest("/sign-up/email", {
      body: { name: "Test Person", email, password: VALID_PASSWORD },
    });
    expect(created.ok).toBe(true);
    const verifyUrl = new URL(lastMailUrl());
    await authRequest(
      `${verifyUrl.pathname.replace(/^\/api\/auth/, "")}${verifyUrl.search}`,
      { method: "GET" },
    );

    await authRequest("/request-password-reset", {
      body: { email, redirectTo: "/reset" },
    });
    const resetToken = new URL(lastMailUrl()).pathname.split("/").pop();
    for (const password of weak) {
      const response = await authRequest("/reset-password", {
        body: { newPassword: password, token: resetToken },
      });
      expect(response.status).toBeGreaterThanOrEqual(400);
    }
    const resetOk = await authRequest("/reset-password", {
      body: { newPassword: "Valid-Pass2!", token: resetToken },
    });
    expect(resetOk.ok).toBe(true);

    const signedIn = await authRequest("/sign-in/email", {
      body: { email, password: "Valid-Pass2!" },
    });
    const cookie = cookieHeader(signedIn);
    for (const password of weak) {
      const response = await authRequest("/change-password", {
        cookie,
        body: { currentPassword: "Valid-Pass2!", newPassword: password },
      });
      expect(response.status).toBeGreaterThanOrEqual(400);
    }
    const changed = await authRequest("/change-password", {
      cookie,
      body: { currentPassword: "Valid-Pass2!", newPassword: "Valid-Pass3!" },
    });
    expect(changed.ok).toBe(true);

    const longOk = `Aa1!${"x".repeat(124)}`;
    const longEmail = uniqueEmail("long");
    const longSignUp = await authRequest("/sign-up/email", {
      body: { name: "Test Person", email: longEmail, password: longOk },
    });
    expect(longSignUp.ok).toBe(true);
  });

  test("1.12 HIBP outage asks the person to try again", async () => {
    process.env.HIBP_DOWN = "1";
    try {
      const response = await authRequest("/sign-up/email", {
        body: {
          name: "Test Person",
          email: uniqueEmail("hibp"),
          password: VALID_PASSWORD,
        },
      });
      expect(response.status).toBeGreaterThanOrEqual(400);
      const payload = (await response.json()) as { message?: string };
      expect(payload.message).toBe(
        "We couldn't check this password. Try again.",
      );
    } finally {
      delete process.env.HIBP_DOWN;
    }
  });

  test("1.13 the 11th wrong sign-in in a minute across two app copies gets 429", { timeout: 30000 }, async () => {
    const email = uniqueEmail("rate");
    await signUpAndVerify(email);
    const first = await startCopy();
    const second = await startCopy();
    const ip = "203.0.113.10";
    try {
      const statuses: number[] = [];
      for (let i = 0; i < 11; i += 1) {
        const port = i % 2 === 0 ? first.port : second.port;
        const response = await postCopy(
          port,
          "/sign-in/email",
          { email, password: "Wrong-Pass1!" },
          ip,
        );
        statuses.push(response.status);
      }
      expect(statuses.slice(0, 10).every((status) => status !== 429)).toBe(true);
      expect(statuses[10]).toBe(429);
    } finally {
      await first.stop();
      await second.stop();
    }
  });

  test("1.4 reset ends old sessions", async () => {
    const email = uniqueEmail("reset");
    await signUpAndVerify(email);
    const first = await authRequest("/sign-in/email", {
      body: { email, password: VALID_PASSWORD },
    });
    const firstCookie = cookieHeader(first);
    await authRequest("/request-password-reset", {
      body: { email, redirectTo: "/reset" },
    });
    const resetToken = new URL(lastMailUrl()).pathname.split("/").pop();
    const reset = await authRequest("/reset-password", {
      body: { newPassword: "Valid-Pass9!", token: resetToken },
    });
    expect(reset.ok).toBe(true);
    const session = await authRequest("/get-session", {
      method: "GET",
      cookie: firstCookie,
    });
    const payload = await session.json();
    expect(payload).toBeNull();
  });

  test("1.18 a Google-only account can add a password and then sign in with email", async () => {
    const email = uniqueEmail("google-password");
    const { cookie } = await signUpAndVerify(email);
    const [user] = await db.select().from(users).where(eq(users.email, email));
    await db.delete(accounts).where(eq(accounts.userId, user!.id));

    await expect(
      auth.api.setPassword({
        body: { newPassword: "short" },
        headers: new Headers({ cookie: cookie ?? "" }),
      }),
    ).rejects.toThrow();

    await auth.api.setPassword({
      body: { newPassword: "Valid-Pass7!" },
      headers: new Headers({ cookie: cookie ?? "" }),
    });
    const signedIn = await authRequest("/sign-in/email", {
      body: { email, password: "Valid-Pass7!" },
    });
    expect(signedIn.ok).toBe(true);
  });

  test("1.18 changing password ends the other session and a new name is stored", async () => {
    const email = uniqueEmail("account");
    const { cookie } = await signUpAndVerify(email);
    const second = await authRequest("/sign-in/email", {
      body: { email, password: VALID_PASSWORD },
    });
    const secondCookie = cookieHeader(second);
    const renamed = await authRequest("/update-user", {
      cookie,
      body: { name: "New Name" },
    });
    expect(renamed.ok).toBe(true);
    const [row] = await db.select().from(users).where(eq(users.email, email));
    expect(row?.name).toBe("New Name");

    const changed = await authRequest("/change-password", {
      cookie,
      body: {
        currentPassword: VALID_PASSWORD,
        newPassword: "Valid-Pass8!",
        revokeOtherSessions: true,
      },
    });
    expect(changed.ok).toBe(true);
    const other = await authRequest("/get-session", {
      method: "GET",
      cookie: secondCookie,
    });
    expect(await other.json()).toBeNull();
  });

  test("6.10 a script in the name is stored as text", async () => {
    const email = uniqueEmail("xss");
    const script = "<script>alert(1)</script>";
    const signUp = await authRequest("/sign-up/email", {
      body: { name: script, email, password: VALID_PASSWORD },
    });
    expect(signUp.ok).toBe(true);
    const [row] = await db.select().from(users).where(eq(users.email, email));
    expect(row?.name).toBe(script);
  });
});
