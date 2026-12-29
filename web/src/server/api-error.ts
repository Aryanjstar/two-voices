export type ErrorCode =
  | "VALIDATION"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "GONE"
  | "RATE_LIMITED"
  | "UNAVAILABLE";

const STATUS: Record<ErrorCode, number> = {
  VALIDATION: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  GONE: 410,
  RATE_LIMITED: 429,
  UNAVAILABLE: 503,
};

const MESSAGE: Record<ErrorCode, string> = {
  VALIDATION: "Check the form and try again.",
  UNAUTHENTICATED: "Sign in to continue.",
  FORBIDDEN: "You cannot do that.",
  NOT_FOUND: "Not found.",
  CONFLICT: "This conversation cannot do that now.",
  GONE: "This link is no longer available.",
  RATE_LIMITED: "Too many attempts. Try again in a minute.",
  UNAVAILABLE: "This is unavailable just now. Try again.",
};

export function apiError(
  code: ErrorCode,
  reason?: string,
  message?: string,
): Response {
  return Response.json(
    {
      error: {
        code,
        ...(reason ? { reason } : {}),
        message: message ?? MESSAGE[code],
      },
    },
    { status: STATUS[code] },
  );
}
