import { spawn, type ChildProcess } from "node:child_process";
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ request }) => {
  await request.post("/api/test/reset-rate-limit");
});

const password = "Valid-Pass1!";

function emailFor(prefix: string): string {
  return `${prefix}-${Date.now()}@example.com`;
}

async function waitForUrl(url: string, timeoutMs: number) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // Server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`server did not start: ${url}`);
}

async function stopChild(child: ChildProcess) {
  if (child.exitCode !== null) return;
  child.kill("SIGTERM");
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve();
    }, 5000);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

test("1.1 Google button starts Google sign-in with the registered callback", async ({
  page,
}) => {
  test.skip(!process.env.GOOGLE_CLIENT_ID, "Google keys are not configured");
  await page.goto("/sign-in");
  await expect(
    page.getByRole("button", { name: "Continue with Google" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await page.waitForURL(/accounts\.google\.com/);
  const url = new URL(page.url());
  expect(url.searchParams.get("redirect_uri")).toBe(
    "http://localhost:3000/api/auth/callback/google",
  );
  expect(url.searchParams.get("scope")?.split(" ").sort()).toEqual([
    "email",
    "openid",
    "profile",
  ]);
});

test("1.2 sign-in page tells the person to use the password when Google is not linked", async ({
  page,
}) => {
  await page.goto("/sign-in?error=account_not_linked");
  await expect(
    page.getByText(
      "This email already has a password. Sign in with your password, then link Google from your account.",
    ),
  ).toBeVisible();
});

test("1.3 Google keys missing hides the button and email sign-in works", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const child = spawn("npx", ["next", "dev", "-p", "3001"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      GOOGLE_CLIENT_ID: "",
      GOOGLE_CLIENT_SECRET: "",
      AUTH_CAPTURE_EMAIL: "1",
      BETTER_AUTH_URL: "http://localhost:3001",
      APP_URL: "http://localhost:3001",
      NEXT_DIST_DIR: ".next/nokeys",
      PORT: "3001",
    },
    stdio: "ignore",
  });
  try {
    await waitForUrl("http://localhost:3001/sign-in", 90_000);
    const page = await browser.newPage();
    await page.goto("http://localhost:3001/sign-in");
    await expect(
      page.getByRole("button", { name: "Continue with Google" }),
    ).toHaveCount(0);
    await expect(page.getByLabel("Email")).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
    await page.close();
  } finally {
    await stopChild(child);
  }
});

test("1.4 sign up, verify, sign out, reset password, sign in", async ({
  page,
  request,
}) => {
  const email = emailFor("flow");
  await page.goto("/sign-up");
  await page.getByLabel("Name").fill("Asha Rao");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();

  const captured = await request.get("/api/test/mailbox");
  expect(captured.ok()).toBeTruthy();
  const mail = (await captured.json()) as { url: string };
  await page.goto(mail.url);
  await expect(page).toHaveURL(/\/home/);

  await page.getByRole("link", { name: "Asha Rao" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in/);

  await page.goto("/reset");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();

  const resetMail = await request.get("/api/test/mailbox");
  const reset = (await resetMail.json()) as { url: string };
  await page.goto(reset.url);
  await page.getByLabel("New password").fill("Valid-Pass9!");
  await page.getByRole("button", { name: "Save password" }).click();
  await expect(page).toHaveURL(/\/sign-in/);

  await request.post("/api/test/reset-rate-limit");
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("Valid-Pass9!");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/home/);
});

test("signed-in session survives opening sign-in and going back", async ({
  page,
  request,
}) => {
  const email = emailFor("stay");
  await page.goto("/sign-up");
  await page.getByLabel("Name").fill("Asha Rao");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  const captured = await request.get("/api/test/mailbox");
  const mail = (await captured.json()) as { url: string };
  await page.goto(mail.url);
  await expect(page).toHaveURL(/\/home/);

  await page.goto("/sign-in");
  await expect(page).toHaveURL(/\/home/);
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Conversations" })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/home/);
  await expect(page.getByRole("heading", { name: /conversation/i })).toBeVisible();
});

test("1.18 change name, change password, link Google control is present", async ({
  page,
  request,
}) => {
  const email = emailFor("account");
  await page.goto("/sign-up");
  await page.getByLabel("Name").fill("Asha Rao");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  const captured = await request.get("/api/test/mailbox");
  const mail = (await captured.json()) as { url: string };
  await page.goto(mail.url);
  await expect(page).toHaveURL(/\/home/);

  await page.goto("/account");
  await page.getByLabel("Name").fill("Asha R");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(page.getByRole("link", { name: "Asha R" })).toBeVisible();

  await page.getByRole("button", { name: "Change password" }).click();
  await page.getByLabel("Current password").fill(password);
  await page.getByLabel("New password").fill("Valid-Pass8!");
  await page.getByRole("button", { name: "Save password" }).click();

  if (process.env.GOOGLE_CLIENT_ID) {
    await expect(page.getByRole("button", { name: "Link Google" })).toBeVisible();
    await page.getByRole("button", { name: "Link Google" }).click();
    await page.waitForURL(/accounts\.google\.com/);
    const url = new URL(page.url());
    expect(url.searchParams.get("redirect_uri")).toBe(
      "http://localhost:3000/api/auth/callback/google",
    );
  }
});

test("6.10 repeated sign-in is limited and a script name is shown as text", async ({
  page,
  request,
}) => {
  const email = emailFor("limit");
  const script = "<script>alert(1)</script>";
  await page.goto("/sign-up");
  await page.getByLabel("Name").fill(script);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/check-email/);
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  const captured = await request.get("/api/test/mailbox");
  const mail = (await captured.json()) as { url: string };
  await page.goto(mail.url);
  await expect(page.getByText(script)).toBeVisible();
  await expect(page.locator("script", { hasText: "alert(1)" })).toHaveCount(0);

  await page.goto("/account");
  await page.getByRole("button", { name: "Sign out" }).click();

  await request.post("/api/test/reset-rate-limit");
  await page.goto("/sign-in");
  for (let i = 0; i < 11; i += 1) {
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("Wrong-Pass1!");
    await page.getByRole("button", { name: "Sign in" }).click();
  }
  await expect(page.getByText(/too many attempts/i)).toBeVisible();
});
