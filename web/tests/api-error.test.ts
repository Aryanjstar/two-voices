import { describe, expect, test } from "vitest";
import { apiError } from "@/server/api-error";

describe("apiError", () => {
  test("returns the API error shape with the matching HTTP status", async () => {
    const response = apiError("NOT_FOUND");
    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({
      error: {
        code: "NOT_FOUND",
        message: "Not found.",
      },
    });
  });

  test("includes a reason when one is given", async () => {
    const response = apiError("CONFLICT", "CALL_FULL");
    expect(response.status).toBe(409);
    const body = await response.json();
    expect(body.error.code).toBe("CONFLICT");
    expect(body.error.reason).toBe("CALL_FULL");
    expect(typeof body.error.message).toBe("string");
  });
});
