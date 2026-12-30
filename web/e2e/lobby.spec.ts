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
  await expect(page.getByRole("button", { name: "Join the call" })).toBeDisabled();
  await page.getByRole("checkbox", { name: /18 or older/ }).check();
  await expect(page.getByRole("button", { name: "Join the call" })).toBeEnabled();
});

test("2.3 echo is removed unless they say they wear headphones", async ({ page }) => {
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
  await expect(page.getByRole("radio", { name: "No" })).toBeChecked();
  await expect.poll(async () => (await micSettings())[0]).toBeTruthy();
  await page.getByRole("radio", { name: "Yes" }).check();
  await expect.poll(micSettings).toEqual([false, false, false]);
});

test("2.15 a camera that cannot be used never blocks joining", async ({ page }) => {
  await page.addInitScript(() => {
    const devices = navigator.mediaDevices;
    const original = devices.getUserMedia.bind(devices);
    devices.getUserMedia = async (constraints) => {
      if (constraints?.video) throw new DOMException("In use", "NotReadableError");
      return original(constraints);
    };
  });
  await signUp(page, "Asha Rao", emailFor("camera"));
  await openLobby(page, "Camera check");
  await expect(page.getByText("We can hear you")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/couldn't use your camera/)).toBeVisible();
  await page.getByRole("checkbox", { name: /18 or older/ }).check();
  await expect(page.getByRole("button", { name: "Join the call" })).toBeEnabled();
});

test("1.22 1.24 a signed-out partner signs up from the link, sees who invited them, then joins", async ({
  page,
  browser,
}) => {
  await signUp(page, "Asha Rao", emailFor("link-host"));
  await openLobby(page, "Weekend plans");
  // Host goes in first, by clicking through, so earlier pages' styles stay loaded.
  await page.getByRole("checkbox", { name: /18 or older/ }).check();
  await page.getByRole("button", { name: "Join the call" }).click();
  const waiting = page.locator(".v .msg");
  await expect(waiting).toContainText("Waiting for");
  await expect(waiting).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(page.getByRole("button", { name: "Start recording" })).toBeDisabled();

  const id = page.url().match(/\/c\/([^/]+)/)![1];
  const body = (await (await page.request.get(`/api/calls/${id}`)).json()) as {
    call: { inviteUrl: string };
  };
  const context = await browser.newContext();
  const partner = await context.newPage();
  const partnerEmail = emailFor("link-partner");
  await partner.goto(body.call.inviteUrl);
  await expect(partner.getByRole("heading", { name: "Asha invited you to talk" })).toBeVisible();
  await partner.getByRole("link", { name: "Sign in to join" }).click();
  const seats = partner.getByRole("img", { name: "Asha invited you. The second seat is yours" });
  await expect(seats).toBeVisible();
  await partner.getByRole("main").getByRole("link", { name: "Create account" }).click();
  await partner.waitForURL(/sign-up/);
  await expect(partner.getByText("Asha invited you to talk.")).toBeVisible();
  await expect(seats).toBeVisible();
  await partner.reload();
  await partner.getByLabel("Name").fill("Kabir Shah");
  await partner.getByLabel("Email").fill(partnerEmail);
  await partner.getByLabel("Password").fill("Valid-Pass1!");
  await partner.getByRole("button", { name: "Create account" }).click();
  await expect(partner.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await partner.getByRole("button", { name: "Send it again" }).click();
  await expect(partner.getByText("Sent again.")).toBeVisible();
  const mail = (await (await partner.request.get("/api/test/mailbox")).json()) as { url: string };
  await partner.goto(mail.url);
  await expect(partner.getByRole("heading", { name: "Asha invited you to talk" })).toBeVisible();
  await partner.getByRole("button", { name: "Join this conversation" }).click();
  await expect(partner).toHaveURL(/\/lobby/);
  await expect(partner.getByText("Do you agree to be recorded?")).toBeVisible();

  // Signed out, or on another device: the same link still brings them back.
  await context.clearCookies();
  await partner.goto(body.call.inviteUrl);
  await expect(partner.getByRole("heading", { name: "Two people have already joined" })).toBeVisible();
  await partner.getByRole("link", { name: "Sign in to go back" }).click();
  await partner.waitForURL(/sign-in/);
  await partner.reload();
  await partner.getByLabel("Email").fill(partnerEmail);
  await partner.getByLabel("Password").fill("Valid-Pass1!");
  await partner.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(partner).toHaveURL(/\/lobby/);
  await context.close();
});
