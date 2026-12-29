import { expect, test } from "@playwright/test";
import { emailFor, openLobby, signUp } from "./lobby-helpers";

test.beforeEach(async ({ request }) => {
  await request.post("/api/test/reset-rate-limit");
});

test("2.1 blocked microphone shows the allow steps", async ({ browser }) => {
  const context = await browser.newContext({ permissions: [] });
  const page = await context.newPage();
  await signUp(page, "Asha Rao", emailFor("blocked"));
  await openLobby(page, "Blocked mic");
  await expect(page.getByText(/blocking the microphone/i)).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByRole("button", { name: "Join without recording" })).toBeDisabled();
  await context.close();
});
