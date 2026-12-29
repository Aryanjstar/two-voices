import { expect, test } from "@playwright/test";

test("5.8 invented, expired-looking and empty share links show the same page", async ({
  page,
}) => {
  const messages: string[] = [];
  for (const token of ["invented-token", "expired-token", "revoked-token"]) {
    await page.goto(`/s/${token}`);
    await expect(page.getByRole("heading", { name: "This link is not available" })).toBeVisible();
    messages.push(await page.locator("main").innerText());
  }
  expect(new Set(messages).size).toBe(1);
});
