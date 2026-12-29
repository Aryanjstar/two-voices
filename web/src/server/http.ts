import { AuthFailure, requireVerifiedUser } from "@/server/auth";
import { apiError } from "@/server/api-error";
import { CallFailure } from "@/server/calls/errors";
import { getEnv } from "@/server/env";

const MAX_BODY_BYTES = 64 * 1024;

export function failureResponse(error: unknown): Response {
  if (error instanceof AuthFailure) {
    return apiError(error.code, error.reason);
  }
  if (error instanceof CallFailure) {
    return apiError(error.code, error.reason, error.message);
  }
  throw error;
}

export async function readJsonBody(request: Request): Promise<unknown> {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(length) && length > MAX_BODY_BYTES) {
    throw new CallFailure("VALIDATION", "INVALID_FIELD");
  }
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) {
    throw new CallFailure("VALIDATION", "INVALID_FIELD");
  }
  if (!text) return {};
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new CallFailure("VALIDATION", "INVALID_FIELD");
  }
}

export function requireSameOrigin(request: Request): void {
  const origin = request.headers.get("origin");
  const allowed = new Set([getEnv().APP_URL, getEnv().BETTER_AUTH_URL]);
  if (!origin || !allowed.has(origin)) {
    throw new CallFailure("FORBIDDEN");
  }
}

export async function requireVerifiedRequest(request: Request) {
  return requireVerifiedUser(request);
}
