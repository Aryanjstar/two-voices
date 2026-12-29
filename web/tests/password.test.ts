import { describe, expect, test } from "vitest";
import { passwordProblems } from "@/server/password";

describe("passwordProblems", () => {
  test("1.12 reports too_short for 11 characters", () => {
    expect(passwordProblems("Short-1!abc")).toContain("too_short");
  });

  test("1.12 accepts a 12 character password with every kind", () => {
    expect(passwordProblems("Valid-Pass1!")).toEqual([]);
  });

  test("1.12 accepts a 128 character password with every kind", () => {
    const password = `Aa1!${"x".repeat(124)}`;
    expect(password).toHaveLength(128);
    expect(passwordProblems(password)).toEqual([]);
  });

  test("1.12 reports too_long for 129 characters", () => {
    const password = `Aa1!${"x".repeat(125)}`;
    expect(password).toHaveLength(129);
    expect(passwordProblems(password)).toContain("too_long");
  });

  test("1.12 reports each missing character kind", () => {
    expect(passwordProblems("VALID-PASS1!")).toContain("no_lower");
    expect(passwordProblems("valid-pass1!")).toContain("no_upper");
    expect(passwordProblems("Valid-Pass!!")).toContain("no_number");
    expect(passwordProblems("ValidPass12")).toContain("no_symbol");
  });
});
