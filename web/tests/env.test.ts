import { describe, expect, test } from "vitest";
import { loadEnv } from "@/server/env";

describe("env", () => {
  test("refuses to start when DATABASE_URL is missing", () => {
    expect(() =>
      loadEnv({
        APP_URL: "http://localhost:3000",
        BETTER_AUTH_URL: "http://localhost:3000",
        BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-12",
      }),
    ).toThrow(/DATABASE_URL/);
  });

  test("reads DATABASE_URL when it is present", () => {
    const env = loadEnv({
      DATABASE_URL: "postgres://localhost:5432/two_voices",
      APP_URL: "http://localhost:3000",
      BETTER_AUTH_URL: "http://localhost:3000",
      BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-12",
    });
    expect(env.DATABASE_URL).toBe("postgres://localhost:5432/two_voices");
  });
});
