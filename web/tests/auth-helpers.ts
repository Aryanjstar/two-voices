import { db } from "@/server/db";
import { accounts, rateLimits, sessions, users, verifications } from "@/server/db/schema";
import { mailbox } from "@/server/mailbox";
import { sql } from "drizzle-orm";

export const AUTH_ORIGIN = "http://localhost:3000";
export const VALID_PASSWORD = "Valid-Pass1!";

export async function resetAuthTables(): Promise<void> {
  mailbox.length = 0;
  await db.execute(
    sql`truncate table call_events, call_participants, calls, sessions, accounts, verifications, rate_limits, users cascade`,
  );
}

export function cookieHeader(response: Response): string {
  const cookies =
    typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()
      : [];
  return cookies
    .map((entry) => entry.split(";")[0])
    .filter(Boolean)
    .join("; ");
}

let ipCounter = 1;

function nextTestIp(): string {
  ipCounter += 1;
  return `203.0.113.${(ipCounter % 200) + 1}`;
}

export async function authRequest(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    cookie?: string;
    ip?: string;
    handler?: (request: Request) => Promise<Response>;
  } = {},
): Promise<Response> {
  const { auth } = await import("@/server/auth");
  const headers = new Headers({
    origin: AUTH_ORIGIN,
    "content-type": "application/json",
  });
  if (options.cookie) headers.set("cookie", options.cookie);
  headers.set("x-forwarded-for", options.ip ?? nextTestIp());
  const handler = options.handler ?? auth.handler;
  return handler(
    new Request(`${AUTH_ORIGIN}/api/auth${path}`, {
      method: options.method ?? "POST",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    }),
  );
}

export function lastMailUrl(): string {
  const last = mailbox.at(-1);
  if (!last) throw new Error("no captured email");
  return last.url;
}

export async function signUpAndVerify(email: string, password = VALID_PASSWORD) {
  const signUp = await authRequest("/sign-up/email", {
    body: { name: "Test Person", email, password },
  });
  if (!signUp.ok) {
    throw new Error(`sign up failed: ${signUp.status} ${await signUp.text()}`);
  }
  const verifyUrl = new URL(lastMailUrl());
  const verifyPath = `${verifyUrl.pathname.replace(/^\/api\/auth/, "")}${verifyUrl.search}`;
  const verified = await authRequest(verifyPath, { method: "GET" });
  return { signUp, verified, cookie: cookieHeader(verified) };
}

export { accounts, rateLimits, sessions, users, verifications };
