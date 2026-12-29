import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { expect, type Page } from "@playwright/test";

const password = "Valid-Pass1!";
const fixtureDir = path.join(process.cwd(), "e2e", "fixtures");
export const toneWav = path.join(fixtureDir, "tone.wav");
export const silentWav = path.join(fixtureDir, "silent.wav");

export function emailFor(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
}

export function ensureFixtures() {
  mkdirSync(fixtureDir, { recursive: true });
  execFileSync("ffmpeg", [
    "-y",
    "-f",
    "lavfi",
    "-i",
    "sine=frequency=440:duration=8",
    "-ac",
    "1",
    "-ar",
    "48000",
    toneWav,
  ]);
  execFileSync("ffmpeg", [
    "-y",
    "-f",
    "lavfi",
    "-i",
    "anullsrc=r=48000:cl=mono",
    "-t",
    "8",
    silentWav,
  ]);
}

export async function signUp(page: Page, name: string, email: string) {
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

export async function openLobby(page: Page, title: string) {
  await page.goto("/new");
  await page.getByLabel("Title").fill(title);
  await page.getByRole("button", { name: "Create and get link" }).click();
  await expect(
    page.getByRole("heading", { name: "Now send this to one person" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Go to the lobby" }).click();
  await expect(page).toHaveURL(/\/c\/.+\/lobby/);
}

