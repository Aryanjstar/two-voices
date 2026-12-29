// Live test 2.13: two browsers join through the TURN relay.
import http from "http";
import fs from "fs";
import { chromium } from "playwright-core";
import { AccessToken } from "livekit-server-sdk";

const H = process.env.LIVEKIT_HOST || "rtc.aryanjaiswal.in";
const S = process.env.LIVEKIT_API_SECRET;
const forceRelay = process.env.FORCE_RELAY === "1";
const room = "relay-" + Date.now().toString(36);
if (!S) {
  console.error("LIVEKIT_API_SECRET is required");
  process.exit(1);
}

const js = fs.readFileSync("node_modules/livekit-client/dist/livekit-client.umd.js");
const srv = http
  .createServer((q, r) => {
    if (q.url == "/l.js") {
      r.setHeader("content-type", "text/javascript");
      return r.end(js);
    }
    r.setHeader("content-type", "text/html");
    r.end("<script src=/l.js></script>");
  })
  .listen(0, "127.0.0.1");
await new Promise((r) => srv.on("listening", r));
const url = "http://localhost:" + srv.address().port + "/";

const tok = async (id) => {
  const t = new AccessToken("chtalk", S, { identity: id, ttl: 300 });
  t.addGrant({ roomJoin: true, room });
  return t.toJwt();
};
const open = async (f) =>
  chromium.launch({
    channel: "chrome",
    headless: true,
    args: [
      "--use-fake-ui-for-media-stream",
      "--use-fake-device-for-media-stream",
      "--use-file-for-fake-audio-capture=" + process.cwd() + "/" + f,
      "--autoplay-policy=no-user-gesture-required",
    ],
  });

const join = async (pg, id) => {
  await pg.goto(url);
  return pg.evaluate(
    async ([ws, t, relay]) => {
      const L = LivekitClient;
      const r = (window.r = new L.Room());
      const opts = relay ? { rtcConfig: { iceTransportPolicy: "relay" } } : {};
      await r.connect(ws, t, opts);
      await r.localParticipant.setMicrophoneEnabled(true, {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      });
      const started = Date.now();
      while (r.remoteParticipants.size < 1 && Date.now() - started < 15000) {
        await new Promise((ok) => setTimeout(ok, 200));
      }
      const stats = [];
      const pcs = [r.engine.pcManager.publisher, r.engine.pcManager.subscriber].filter(Boolean);
      for (const pc of pcs) {
        const report = await pc.getStats();
        const byId = {};
        report.forEach((x) => {
          byId[x.id] = x;
        });
        report.forEach((x) => {
          if (x.type == "candidate-pair" && (x.nominated || x.state == "succeeded")) {
            const local = byId[x.localCandidateId];
            const remote = byId[x.remoteCandidateId];
            stats.push({
              localType: local?.candidateType,
              remoteType: remote?.candidateType,
              protocol: local?.protocol || remote?.protocol,
              relayProtocol: local?.relayProtocol,
              url: local?.url,
              remotePort: remote?.port,
              localPort: local?.port,
            });
          }
        });
      }
      return {
        state: r.state,
        remotes: r.remoteParticipants.size,
        stats,
      };
    },
    ["wss://" + H, await tok(id), forceRelay],
  );
};

const [a, b] = await Promise.all([open("hi.wav"), open("en.wav")]);
try {
  const pa = await a.newPage(),
    pb = await b.newPage();
  const [ja, jb] = await Promise.all([join(pa, "seat-a"), join(pb, "seat-b")]);
  const usedRelay = (j) =>
    j.stats.some((s) => s.localType == "relay" || s.remoteType == "relay");
  console.log("2.13 seat A", JSON.stringify(ja));
  console.log("2.13 seat B", JSON.stringify(jb));
  if (ja.state != "connected" || jb.state != "connected") {
    throw new Error("2.13 call did not connect");
  }
  if (ja.remotes < 1 || jb.remotes < 1) {
    throw new Error("2.13 each side did not see the other");
  }
  if (!usedRelay(ja) || !usedRelay(jb)) {
    throw new Error("2.13 call did not use the relay");
  }
  console.log("2.13 pass");
} finally {
  await a.close();
  await b.close();
  srv.close();
}
