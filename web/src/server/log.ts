const KNOWN_FIELDS = new Set([
  "ts",
  "level",
  "service",
  "event",
  "call_id",
  "participant_id",
  "trace_id",
  "attempt",
  "duration_ms",
  "error_code",
]);

const BLOCKED_FIELDS = new Set(["email", "token", "url", "text"]);

export type LogFields = {
  ts?: string;
  level?: string;
  service?: string;
  call_id?: string;
  participant_id?: string;
  trace_id?: string;
  attempt?: number;
  duration_ms?: number;
  error_code?: string;
};

function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

export function log(event: string, fields: LogFields = {}): void {
  const cleaned: Record<string, unknown> = {
    ts: new Date().toISOString(),
    level: "info",
    service: "web",
    event,
  };

  for (const [key, value] of Object.entries(fields)) {
    const blocked = BLOCKED_FIELDS.has(key) || !KNOWN_FIELDS.has(key);
    if (blocked) {
      if (isProduction()) {
        continue;
      }
      throw new Error(`Log field is not allowed: ${key}`);
    }
    if (value !== undefined) {
      cleaned[key] = value;
    }
  }

  console.log(JSON.stringify(cleaned));
}
