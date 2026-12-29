import { expect, test } from "@playwright/test";
import { emailFor, ensureFixtures, openLobby, signUp, toneWav } from "./lobby-helpers";

test.beforeEach(async ({ request }) => {
  await request.post("/api/test/reset-rate-limit");
});

test.use({
  permissions: ["microphone", "camera"],
  launchOptions: {
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      `--use-file-for-fake-audio-capture=${toneWav}`,
    ],
  },
});

test.beforeAll(() => {
  ensureFixtures();
});

test("3.1 notice boxes start empty and Hindi can be read", async ({ page }) => {
  await signUp(page, "Asha Rao", emailFor("notice"));
  await openLobby(page, "Notice check");
  await expect(page.getByRole("checkbox", { name: /Record this conversation/ })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: /train AI/ })).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: /18 or older/ })).not.toBeChecked();
  await page.getByRole("button", { name: "हिन्दी में पढ़ें" }).click();
  await expect(page.getByRole("button", { name: "Read in English" })).toBeVisible();
});

test("3.2 join stays disabled until 18 or older is confirmed", async ({ page }) => {
  await signUp(page, "Asha Rao", emailFor("adult"));
  await openLobby(page, "Adult check");
  await expect(page.getByText("We can hear you")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("button", { name: "Join without recording" })).toBeDisabled();
  await page.getByRole("checkbox", { name: /18 or older/ }).check();
  await expect(page.getByRole("button", { name: "Join without recording" })).toBeEnabled();
});

test("2.3 headphones yes keeps processing off, no removes echo", async ({ page }) => {
  await page.addInitScript(() => {
    const devices = navigator.mediaDevices;
    const original = devices.getUserMedia.bind(devices);
    devices.getUserMedia = async (constraints) => {
      const stream = await original(constraints);
      const track = stream.getAudioTracks()[0];
      if (track) (window as unknown as { mic: MediaStreamTrack }).mic = track;
      return stream;
    };
  });
  const micSettings = () =>
    page.evaluate(() => {
      const settings = (window as unknown as { mic?: MediaStreamTrack }).mic?.getSettings();
      return [settings?.echoCancellation, settings?.noiseSuppression, settings?.autoGainControl];
    });
  await signUp(page, "Asha Rao", emailFor("phones"));
  await openLobby(page, "Headphones check");
  await expect.poll(micSettings).toEqual([false, false, false]);
  await page.getByRole("radio", { name: "No" }).check();
  await expect.poll(async () => (await micSettings())[0]).toBeTruthy();
});
