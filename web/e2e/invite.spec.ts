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

async function createConversation(page: Page, title: string) {
  await page.goto("/new");
  await page.getByLabel("Title").fill(title);
  await page.getByRole("button", { name: "Create and get link" }).click();
  await expect(
    page.getByRole("heading", { name: "Now send this to one person" }),
  ).toBeVisible();
}

test("1.10 host opens their own invite and reaches the lobby as host", async ({
  page,
}) => {
  await signUp(page, "Asha Rao", emailFor("host-invite"));
  await createConversation(page, "Food in Delhi");
  const link = await page.locator(".msg .u").innerText();
  await page.goto(link.startsWith("http") ? link : `http://${link}`);
  await expect(page).toHaveURL(/\/c\/.+\/lobby/);
  await expect(page.getByText(/host/i)).toBeVisible();
});

test("1.14 partner accepts, closes the tab, and opens the same invite again", async ({
  browser,
}) => {
  const hostContext = await browser.newContext();
  const partnerContext = await browser.newContext();
  const hostPage = await hostContext.newPage();
  const partnerPage = await partnerContext.newPage();

  await signUp(hostPage, "Asha Rao", emailFor("host-again"));
  await createConversation(hostPage, "Weekend plans");
  const inviteUrl = await hostPage.locator(".msg .u").innerText();
  const url = inviteUrl.startsWith("http") ? inviteUrl : `http://${inviteUrl}`;

  await signUp(partnerPage, "Kabir Shah", emailFor("partner-again"));
  await partnerPage.goto(url);
  await partnerPage.getByRole("button", { name: /join/i }).click();
  await expect(partnerPage).toHaveURL(/\/c\/.+\/lobby/);
  await partnerPage.close();

  const again = await partnerContext.newPage();
  await again.goto(url);
  await expect(again.getByText("This conversation is full")).toHaveCount(0);
  await expect(again).toHaveURL(/\/c\/.+\/lobby/);

  await hostContext.close();
  await partnerContext.close();
});

test("1.16 host, partner and a stranger open /home", async ({ browser }) => {
  const hostContext = await browser.newContext();
  const partnerContext = await browser.newContext();
  const strangerContext = await browser.newContext();
  const hostPage = await hostContext.newPage();
  const partnerPage = await partnerContext.newPage();
  const strangerPage = await strangerContext.newPage();

  await signUp(hostPage, "Asha Rao", emailFor("home-host"));
  await createConversation(hostPage, "College stories");
  const inviteUrl = await hostPage.locator(".msg .u").innerText();
  const url = inviteUrl.startsWith("http") ? inviteUrl : `http://${inviteUrl}`;

  await signUp(partnerPage, "Kabir Shah", emailFor("home-partner"));
  await partnerPage.goto(url);
  await partnerPage.getByRole("button", { name: /join/i }).click();
  await expect(partnerPage).toHaveURL(/\/c\/.+\/lobby/);

  await signUp(strangerPage, "Dev Patel", emailFor("home-stranger"));

  await hostPage.goto("/home");
  await partnerPage.goto("/home");
  await strangerPage.goto("/home");

  const callTitle = (p: typeof hostPage) =>
    p.locator("strong", { hasText: "College stories" });
  await expect(callTitle(hostPage)).toBeVisible();
  await expect(callTitle(partnerPage)).toBeVisible();
  await expect(callTitle(strangerPage)).toHaveCount(0);

  await hostContext.close();
  await partnerContext.close();
  await strangerContext.close();
});

test("1.17 WhatsApp, copy message and copy link after creating, Hindi title included", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await signUp(page, "Asha Rao", emailFor("share"));
  await createConversation(page, "पहली नौकरी");

  const message = await page.locator("blockquote.msg").innerText();
  expect(message).toContain("पहली नौकरी");
  expect(message).toMatch(/Hinglish|Hindi|English/);
  expect(message).not.toMatch(/@example\.com/);
  expect(message).not.toContain("Asha");

  const inviteUrl = await page.locator(".msg .u").innerText();
  const whatsapp = page.getByRole("link", { name: "Send on WhatsApp" });
  await expect(whatsapp).toHaveAttribute("href", /https:\/\/wa\.me\/\?text=/);
  const href = await whatsapp.getAttribute("href");
  expect(decodeURIComponent(href ?? "")).toContain("पहली नौकरी");
  expect(decodeURIComponent(href ?? "")).toContain(inviteUrl);

  await page.getByRole("button", { name: "Copy message" }).click();
  const copiedMessage = await page.evaluate(() => navigator.clipboard.readText());
  expect(copiedMessage).toContain("पहली नौकरी");
  expect(copiedMessage).toContain(inviteUrl);

  await page.getByRole("button", { name: "Copy link only" }).click();
  const copiedLink = await page.evaluate(() => navigator.clipboard.readText());
  expect(copiedLink).toContain(inviteUrl);
  expect(copiedLink).not.toContain("Let's record");
});

test("1.19 Instagram and LinkedIn in-app browsers ask to open Chrome or Safari", async ({
  browser,
}) => {
  const setup = await browser.newContext();
  const setupPage = await setup.newPage();
  await signUp(setupPage, "Asha Rao", emailFor("inapp-host"));
  await createConversation(setupPage, "Morning routines");
  const inviteUrl = await setupPage.locator(".msg .u").innerText();
  const url = inviteUrl.startsWith("http") ? inviteUrl : `http://${inviteUrl}`;
  await setup.close();

  for (const userAgent of [
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 312.0.0.0.0",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [LinkedInApp]",
  ]) {
    const context = await browser.newContext({ userAgent });
    const page = await context.newPage();
    await page.goto(url);
    await expect(page.getByText("Open this in Chrome or Safari")).toBeVisible();
    await expect(page.getByRole("button", { name: /copy link/i })).toBeVisible();
    await context.close();
  }
});

test("1.20 host emails the invite from the page", async ({ page }) => {
  await signUp(page, "Asha Rao", emailFor("host-mail"));
  await createConversation(page, "Food in Delhi");
  const link = await page.locator(".msg .u").innerText();
  await page.getByLabel("Partner's email").fill("kabir@example.com");
  await page.getByRole("button", { name: "Send invite" }).click();
  await expect(page.getByText("Invite sent to kabir@example.com")).toBeVisible();
  const captured = await page.request.get("/api/test/mailbox");
  const mail = (await captured.json()) as { url: string; kind: string };
  expect(mail.kind).toBe("invite");
  expect(mail.url).toContain(link.replace(/^https?:\/\//, ""));
});
