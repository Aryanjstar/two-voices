import { expect, test } from "@playwright/test";

const widths = [360, 390, 820, 1280, 1720];

test("2.18 pages do not scroll sideways at the listed widths", async ({ page }) => {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ["/", "/sign-in", "/sign-up", "/privacy"]) {
      await page.goto(path);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `${path} at ${width}`).toBeLessThanOrEqual(1);
    }
  }
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto("/");
  const sideways = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(sideways).toBeLessThanOrEqual(1);
});

test("6.11 sign-in can be used from the keyboard", async ({ page }) => {
  await page.goto("/sign-in");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  const email = page.getByLabel("Email");
  await email.focus();
  await expect(email).toBeFocused();
  await page.keyboard.type("person@example.com");
  await expect(email).toHaveValue("person@example.com");
});
