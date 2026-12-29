import { afterEach, describe, expect, test, vi } from "vitest";
import { log } from "@/server/log";

describe("log", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  test.each(["email", "token", "url", "text"] as const)(
    "throws in tests when a field is named %s",
    (field) => {
      expect(() => log("health.check", { [field]: "secret-value" })).toThrow();
    },
  );

  test("throws in tests when a field name is unknown", () => {
    expect(() =>
      log("health.check", { mystery: "nope" } as never),
    ).toThrow();
  });

  test("accepts known field names", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    expect(() =>
      log("health.check", {
        level: "info",
        service: "web",
        call_id: "call-1",
        participant_id: "p-1",
        trace_id: "t-1",
      }),
    ).not.toThrow();
    expect(spy).toHaveBeenCalled();
    const line = String(spy.mock.calls[0]?.[0]);
    expect(line).toContain("health.check");
    expect(line).not.toContain("secret-value");
  });

  test.each(["email", "token", "url", "text"] as const)(
    "drops %s in production instead of writing it",
    (field) => {
      vi.stubEnv("NODE_ENV", "production");
      const spy = vi.spyOn(console, "log").mockImplementation(() => {});
      expect(() =>
        log("health.check", {
          level: "info",
          [field]: "must-not-appear",
        }),
      ).not.toThrow();
      const written = spy.mock.calls.map((call) => String(call[0])).join("\n");
      expect(written).not.toContain("must-not-appear");
      expect(written).not.toContain(`"${field}"`);
    },
  );
});
