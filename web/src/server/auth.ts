import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { haveIBeenPwned } from "better-auth/plugins";
import { db } from "@/server/db";
import * as schema from "@/server/db/schema";
import { sendAuthEmail } from "@/server/email";
import { getEnv } from "@/server/env";
import { passwordProblems } from "@/server/password";

const PASSWORD_PATHS = new Set([
  "/sign-up/email",
  "/reset-password",
  "/change-password",
]);

const HIBP_DOWN_MESSAGE = "We couldn't check this password. Try again.";

export type User = {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image?: string | null;
};

export class AuthFailure extends Error {
  readonly code: "UNAUTHENTICATED" | "FORBIDDEN";
  readonly reason?: string;

  constructor(code: "UNAUTHENTICATED" | "FORBIDDEN", reason?: string) {
    super(reason ?? code);
    this.code = code;
    this.reason = reason;
  }
}

function googleConfigured(): boolean {
  const env = getEnv();
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

function passwordFromBody(
  path: string,
  body: Record<string, unknown> | undefined,
): string | undefined {
  if (!body) return undefined;
  if (path === "/sign-up/email" && typeof body.password === "string") {
    return body.password;
  }
  if (typeof body.newPassword === "string") return body.newPassword;
  return undefined;
}

function stripGoogleTokens<T extends Record<string, unknown>>(account: T): T {
  return {
    ...account,
    accessToken: null,
    refreshToken: null,
    idToken: null,
    accessTokenExpiresAt: null,
    refreshTokenExpiresAt: null,
  };
}

export const auth = betterAuth({
  secret: getEnv().BETTER_AUTH_SECRET,
  baseURL: getEnv().BETTER_AUTH_URL,
  trustedOrigins: [getEnv().APP_URL, getEnv().BETTER_AUTH_URL],
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: {
      user: schema.users,
      session: schema.sessions,
      account: schema.accounts,
      verification: schema.verifications,
      rateLimit: schema.rateLimits,
    },
  }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await sendAuthEmail({ kind: "reset", url, to: user.email });
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendAuthEmail({ kind: "verify", url, to: user.email });
    },
  },
  socialProviders: googleConfigured()
    ? {
        google: {
          clientId: getEnv().GOOGLE_CLIENT_ID as string,
          clientSecret: getEnv().GOOGLE_CLIENT_SECRET as string,
          disableDefaultScope: true,
          scope: ["openid", "email", "profile"],
          includeGrantedScopes: false,
        },
      }
    : undefined,
  account: {
    updateAccountOnSignIn: false,
    accountLinking: {
      disableImplicitLinking: true,
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
  },
  rateLimit: {
    enabled: true,
    storage: "database",
    customRules: {
      "/sign-in/email": { window: 60, max: 10 },
    },
  },
  advanced: {
    ipAddress: {
      ipAddressHeaders: ["x-forwarded-for"],
    },
  },
  databaseHooks: {
    account: {
      create: {
        before: async (account) => ({ data: stripGoogleTokens(account) }),
      },
      update: {
        before: async (account) => ({ data: stripGoogleTokens(account) }),
      },
    },
  },
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (!PASSWORD_PATHS.has(ctx.path)) return;
      const password = passwordFromBody(
        ctx.path,
        ctx.body as Record<string, unknown> | undefined,
      );
      if (!password) return;
      if (passwordProblems(password).length > 0) {
        throw new APIError("BAD_REQUEST", {
          code: "WEAK_PASSWORD",
          message: "Choose a stronger password.",
        });
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      const returned = ctx.context.returned;
      if (
        returned &&
        typeof returned === "object" &&
        "message" in returned &&
        typeof returned.message === "string" &&
        returned.message.toLowerCase().includes("failed to check password")
      ) {
        throw new APIError("INTERNAL_SERVER_ERROR", {
          message: HIBP_DOWN_MESSAGE,
        });
      }
    }),
  },
  onAPIError: {
    errorURL: `${getEnv().APP_URL}/sign-in`,
  },
  plugins: [haveIBeenPwned(), nextCookies()],
});

export function googleSignInEnabled(): boolean {
  return googleConfigured();
}

export async function requireUser(req: Request): Promise<User> {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session?.user) {
    throw new AuthFailure("UNAUTHENTICATED");
  }
  return session.user;
}

export async function requireVerifiedUser(req: Request): Promise<User> {
  const user = await requireUser(req);
  if (!user.emailVerified) {
    throw new AuthFailure("FORBIDDEN", "EMAIL_NOT_VERIFIED");
  }
  return user;
}

export function withClientAddress(request: Request): Request {
  const forwarded = request.headers.get("x-forwarded-for");
  if (!forwarded) return request;
  const rightmost = forwarded
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .at(-1);
  if (!rightmost || rightmost === forwarded.trim()) return request;
  const headers = new Headers(request.headers);
  headers.set("x-forwarded-for", rightmost);
  return new Request(request, { headers });
}
