import type { ErrorCode } from "@/server/api-error";

export class CallFailure extends Error {
  readonly code: ErrorCode;
  readonly reason?: string;

  constructor(code: ErrorCode, reason?: string, message?: string) {
    super(message ?? reason ?? code);
    this.code = code;
    this.reason = reason;
  }
}
