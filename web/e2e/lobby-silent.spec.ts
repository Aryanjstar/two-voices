import { expect, test } from "@playwright/test";
import { emailFor, ensureFixtures, openLobby, signUp, silentWav } from "./lobby-helpers";

test.beforeEach(async ({ request }) => {
  await request.post("/api/test/reset-rate-limit");
});

test.use({
  permissions: ["microphone", "camera"],
  launchOptions: {
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      `--use-file-for-fake-audio-capture=${silentWav}`,
    ],
  },
});

test.beforeAll(() => {
  ensureFixtures();
});

test("2.2 a silent microphone is pointed out but does not lock anyone out", async ({ page }) => {
  await signUp(page, "Asha Rao", emailFor("silent"));
  await openLobby(page, "Silent check");
  await page.getByRole("checkbox", { name: /18 or older/ }).check();
  await expect(page.getByText("Waiting for your voice")).toBeVisible();
  await expect(page.getByText(/haven't heard you yet/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Join without recording" })).toBeEnabled();
});
