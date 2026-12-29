import { expect, test, type Page } from "@playwright/test";

test.beforeEach(async ({ request }) => {
  await request.post("/api/test/reset-rate-limit");
});

const password = "Valid-Pass1!";

function emailFor(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
}

async function signUp(page: Page, name: string, email: string) {
  await page.goto("/sign-up");
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  const captured = await page.request.get("/api/test/mailbox");
  const mail = (await captured.json()) as { url: string };
  await page.goto(mail.url);
  await expect(page).toHaveURL(/\/home/);
}

test("2.5 partner calling the end-for-both route gets HOST_ONLY", async ({
  browser,
}) => {
  const hostContext = await browser.newContext();
  const partnerContext = await browser.newContext();
  const hostPage = await hostContext.newPage();
  const partnerPage = await partnerContext.newPage();

  await signUp(hostPage, "Asha Rao", emailFor("end-host"));
  await hostPage.goto("/new");
  await hostPage.getByLabel("Title").fill("Evening news");
  await hostPage.getByRole("button", { name: "Create and get link" }).click();
  await expect(
    hostPage.getByRole("heading", { name: "Now send this to one person" }),
  ).toBeVisible();
  const inviteUrl = await hostPage.locator(".msg .u").innerText();
  const url = inviteUrl.startsWith("http") ? inviteUrl : `http://${inviteUrl}`;

  await signUp(partnerPage, "Kabir Shah", emailFor("end-partner"));
  await partnerPage.goto(url);
  await partnerPage.getByRole("button", { name: /join/i }).click();
  await expect(partnerPage).toHaveURL(/\/c\/.+\/lobby/);

  const callId = partnerPage.url().match(/\/c\/([^/]+)\//)?.[1];
  expect(callId).toBeTruthy();

  const response = await partnerPage.request.post(`/api/calls/${callId}/end`, {
    headers: { origin: "http://localhost:3000" },
  });
  expect(response.status()).toBe(403);
  const body = (await response.json()) as { error: { reason?: string } };
  expect(body.error.reason).toBe("HOST_ONLY");

  await hostContext.close();
  await partnerContext.close();
});
