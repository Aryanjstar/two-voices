// One real two-person call: sign up, agree, talk, record, end, download.
// Runs the local app against the real call and recording machines.
// Needs: LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET, APP_LOG (dev server log), HOST_WAV, PARTNER_WAV.
import { chromium, devices } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { AccessToken, EgressClient, RoomServiceClient } from "livekit-server-sdk";

const BASE = "http://localhost:3000";
const OUT = process.env.OUT ?? "/tmp/full-call";
const SECONDS = Number(process.env.TALK_SECONDS ?? 45);
const { LIVEKIT_URL, LIVEKIT_API_KEY: KEY, LIVEKIT_API_SECRET: SECRET } = process.env;
const password = `Aa1!${randomUUID()}`;
mkdirSync(OUT, { recursive: true });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const say = (...a) => console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s`, ...a);

// LiveKit reports events to the live site, so repeat them to this local app.
const http = LIVEKIT_URL.replace(/^ws/, "http");
const rooms = new RoomServiceClient(http, KEY, SECRET);
const egress = new EgressClient(http, KEY, SECRET);
async function hook(event) {
  const body = JSON.stringify({ id: randomUUID(), createdAt: String(Math.floor(Date.now() / 1000)), ...event });
  const token = new AccessToken(KEY, SECRET, { ttl: 60 });
  token.sha256 = createHash("sha256").update(body).digest("base64");
  const r = await fetch(`${BASE}/api/webhooks/livekit`, { method: "POST", body, headers: { authorization: await token.toJwt() } });
  if (!r.ok) say("webhook refused", r.status);
}
let relay = true;
const present = new Set();
const seen = new Map();
async function relayLoop(getRoom) {
  while (relay) {
    const name = getRoom();
    if (name) {
      const people = await rooms.listParticipants(name).catch(() => []);
      for (const p of people) {
        if (present.has(p.identity) || p.state !== 2) continue;
        present.add(p.identity);
        // Both arrive twice at once, as they can with two copies of the site.
        await Promise.all([1, 2].map(() => hook({ event: "participant_joined", room: { name }, participant: { identity: p.identity } })));
      }
      for (const e of await egress.listEgress({ roomName: name }).catch(() => [])) {
        if (seen.get(e.egressId) === e.status) continue;
        seen.set(e.egressId, e.status);
        const names = ["EGRESS_STARTING", "EGRESS_ACTIVE", "EGRESS_ENDING", "EGRESS_COMPLETE", "EGRESS_FAILED", "EGRESS_ABORTED"];
        say("recorder", e.egressId.slice(0, 7), names[e.status], e.error || "");
        if (e.status === 0) continue;
        await hook({ event: e.status >= 3 ? "egress_ended" : "egress_updated", egressInfo: { egressId: e.egressId, roomName: name, status: names[e.status], error: e.error } });
      }
    }
    await wait(700);
  }
}

const open = (wav) => chromium.launch({
  channel: "chrome",
  args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${wav}`, "--autoplay-policy=no-user-gesture-required"],
});
async function signUp(page, name, email) {
  await page.goto(`${BASE}/sign-up`);
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByRole("heading", { name: "Check your email" }).waitFor();
  let link;
  for (let i = 0; i < 30 && !link; i++) {
    const links = [...readFileSync(process.env.APP_LOG, "utf8").matchAll(/Auth email link: (\S+)/g)].map((m) => m[1]);
    if (links.length > signUp.used) link = links[signUp.used++];
    else await wait(300);
  }
  await page.goto(link);
  await page.goto(`${BASE}/home`);
  if (page.url().includes("sign-in")) {
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
  }
  await page.waitForURL(/\/home/, { timeout: 30000 });
}
signUp.used = 0;

// PARTNER_DEVICE="Pixel 7" joins the partner from a phone-sized touch screen.
const phone = process.env.PARTNER_DEVICE ? devices[process.env.PARTNER_DEVICE] : {};
const READY_MS = Number(process.env.READY_SECONDS ?? 240) * 1000;
const [ba, bb] = await Promise.all([open(process.env.HOST_WAV), open(process.env.PARTNER_WAV)]);
const host = await (await ba.newContext({ acceptDownloads: true })).newPage();
const partner = await (await bb.newContext({ ...phone, acceptDownloads: true })).newPage();
for (const [n, p] of [["host", host], ["partner", partner]]) {
  p.setDefaultTimeout(20000);
  await p.addInitScript(() => {
    const d = navigator.mediaDevices, get = d.getUserMedia.bind(d);
    d.getUserMedia = async (c) => { const m = await get(c); window.__mic = m.getAudioTracks()[0] ?? window.__mic; return m; };
  });
  p.on("pageerror", (e) => say(n, "page error", e.message.slice(0, 200)));
  p.on("console", (m) => m.type() === "error" && say(n, "console", m.text().slice(0, 200)));
}
// What a tile (0 = you, 1 = the other person) really shows: "figure", "video" or "blank".
const tile = (p, n) => p.evaluate(async (at) => {
  const box = document.querySelectorAll(".videos .v")[at], v = box.querySelector("video");
  if (box.querySelector("svg.who")) return getComputedStyle(v).display === "none" ? "figure" : "both";
  const from = v.currentTime; await new Promise((r) => setTimeout(r, 600));
  return getComputedStyle(v).display !== "none" && v.videoWidth > 0 && v.currentTime > from ? "video" : "blank";
}, n);
const expectTiles = async (what, want) => {
  let got;
  for (let i = 0; i < 12; i++) {
    got = (await Promise.all([tile(host, 0), tile(host, 1), tile(partner, 0), tile(partner, 1)])).join(" ");
    if (got === want) return say("camera:", what, "OK");
    await wait(400);
  }
  throw new Error(`camera: ${what}: wanted ${want}, got ${got}`);
};
let room;
try {
  const s = Date.now();
  await signUp(host, "Asha Rao", `asha-${s}@example.com`);
  say("host signed in");
  await host.goto(`${BASE}/new`);
  await host.getByLabel("Title").fill("Food in Delhi");
  await host.getByRole("button", { name: "Create and get link" }).click();
  await host.getByRole("heading", { name: "Now send this to one person" }).waitFor();
  const text = await host.locator(".msg .u").innerText();
  const invite = text.startsWith("http") ? text : `http://${text}`;
  const id = host.url().match(/\/c\/([^/]+)/)[1];
  room = execFileSync("psql", ["postgres://127.0.0.1:5432/two_voices", "-Atc", `select room_name from calls where id='${id}'`], { encoding: "utf8" }).trim();
  void relayLoop(() => room);
  const enter = async (p, name) => {
    await p.getByText("We can hear you", { exact: true }).waitFor({ timeout: 30000 });
    await p.getByLabel("Record this conversation").check();
    await p.getByLabel("I am 18 or older").check();
    await p.screenshot({ path: `${OUT}/lobby-${name}.png`, fullPage: true });
    await p.getByRole("button", { name: "Join the call" }).click();
    await p.waitForURL(/\/call$/, { timeout: 30000 });
  };
  // The host goes in first and waits, as people do in real life.
  await host.getByRole("link", { name: "Go to the lobby" }).click();
  await enter(host, "host");
  await host.getByText("In the call", { exact: true }).waitFor();
  await wait(3000);
  await host.screenshot({ path: `${OUT}/waiting.png` });
  say("host waiting alone in the call");
  await partner.goto(invite);
  await partner.getByRole("link", { name: "Sign in to join" }).waitFor();
  await signUp(partner, "Kabir Shah", `kabir-${s}@example.com`);
  await partner.goto(invite);
  await partner.waitForURL(/\/lobby/);
  await partner.getByText("Asha Rao is here and waiting for you").waitFor();
  await enter(partner, "partner");
  await Promise.all([host, partner].map((p) => p.getByText("You both agreed.").waitFor({ timeout: 20000 })));
  say("both in the call");
  await wait(5000);
  if (await host.locator(".badge.live").count()) throw new Error("recording started by itself");
  await host.screenshot({ path: `${OUT}/ready.png` });
  await partner.screenshot({ path: `${OUT}/ready-partner.png` });
  say("mic echo removal", JSON.stringify(await Promise.all([host, partner].map((p) => p.evaluate(() => window.__mic?.getSettings().echoCancellation)))));
  await partner.getByRole("button", { name: "Start recording" }).click();
  say("partner pressed start");
  await Promise.all([host, partner].map((p) => p.locator(".badge.live").waitFor({ timeout: 60000 })));
  say("RECORDING shown to both");
  await wait(6000);
  await Promise.all([host, partner].map(async (p) => {
    const heard = await p.evaluate(async () => {
      const a = document.querySelector("audio"), v = document.querySelectorAll("video")[1];
      const c = new AudioContext(), n = c.createAnalyser(); await c.resume();
      c.createMediaStreamSource(a.srcObject).connect(n);
      const d = new Float32Array(2048); let max = 0;
      for (let i = 0; i < 140; i++) { n.getFloatTimeDomainData(d); for (const x of d) max = Math.max(max, Math.abs(x)); await new Promise((r) => setTimeout(r, 100)); }
      return { peak: +max.toFixed(3), playing: !a.paused, muted: a.muted, otherVideo: `${v?.videoWidth}x${v?.videoHeight}` };
    });
    say(p === host ? "host hears partner" : "partner hears host", JSON.stringify(heard));
    if (!(heard.peak > 0.02) || !heard.playing) throw new Error("no sound from the other person");
  }));
  await host.screenshot({ path: `${OUT}/call.png` });
  await partner.screenshot({ path: `${OUT}/call-partner.png` });
  await partner.getByRole("button", { name: "Mute", exact: true }).click();
  await wait(1500);
  await partner.getByRole("button", { name: "Unmute" }).click();
  const camera = (p, name) => p.getByRole("button", { name }).click();
  await expectTiles("both on", "video video video video");
  await camera(partner, "Stop video"); await expectTiles("partner off", "video figure figure video");
  await camera(host, "Stop video"); await expectTiles("both off", "figure figure figure figure");
  await host.screenshot({ path: `${OUT}/cameras-off.png` }); await wait(3000);
  await camera(host, "Start video"); await camera(partner, "Start video"); await expectTiles("both on again", "video video video video");
  await wait(SECONDS * 1000);
  await host.getByRole("button", { name: "End for both" }).click();
  await host.getByRole("dialog").getByRole("button", { name: "End for both" }).click();
  await Promise.all([host, partner].map((p) => p.waitForURL(/\/c\/[^/]+$/, { timeout: 60000 })));
  say("ended, both on the result page");
  await Promise.all([host, partner].map((p) => p.getByText(/Your conversation is ready|Audio is ready|could not be prepared/).waitFor({ timeout: READY_MS })));
  say("result:", await host.locator(".lead").first().innerText());
  await host.locator(".turns li").first().waitFor({ timeout: 10000 }).catch(() => say("no transcript lines"));
  const playing = await host.evaluate(async () => {
    const a = document.querySelector("audio"); await a.play(); await new Promise((r) => setTimeout(r, 2500));
    const at = a.currentTime; a.pause(); return { length: a.duration, playedTo: at };
  });
  say("plays in the page", JSON.stringify(playing));
  await host.getByRole("button", { name: "Show video" }).click();
  await wait(2500);
  say("video", await host.evaluate(() => { const v = document.querySelector("video"); return `${v.videoWidth}x${v.videoHeight} ${v.duration}s error=${v.error?.message ?? "none"}`; }));
  await host.screenshot({ path: `${OUT}/result.png`, fullPage: true });
  await partner.setViewportSize({ width: 390, height: 844 });
  await partner.screenshot({ path: `${OUT}/result-phone.png`, fullPage: true });
  for (const [who, p] of [["host", host], ["partner", partner]]) {
    const links = p.locator("aside a");
    say(who, "sees", await links.count(), "downloads");
    for (let i = 0; i < (who === "host" ? await links.count() : 1); i++) {
      const [d] = await Promise.all([p.waitForEvent("download", { timeout: 60000 }), links.nth(i).click()]);
      await d.saveAs(`${OUT}/${who}/${d.suggestedFilename()}`);
      say(who, "downloaded", d.suggestedFilename());
    }
  }
  say("PASS");
} catch (error) {
  say("FAIL", error.message);
  say("host", host.url(), (await host.locator("body").innerText().catch(() => "")).slice(0, 500));
  say("partner", partner.url(), (await partner.locator("body").innerText().catch(() => "")).slice(0, 500));
  await host.screenshot({ path: `${OUT}/fail-host.png` }).catch(() => {});
  await partner.screenshot({ path: `${OUT}/fail-partner.png` }).catch(() => {});
  process.exitCode = 1;
} finally {
  relay = false;
  if (process.exitCode && room) await rooms.deleteRoom(room).catch(() => {});
  await Promise.all([ba.close(), bb.close()]);
}
