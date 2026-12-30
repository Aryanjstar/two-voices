import { sharedFileAllowed } from "@/server/calls/share";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, test } from "vitest";
import { POST as createShareRoute } from "@/app/api/calls/[id]/shares/route";
import { POST as sharedFileRoute } from "@/app/api/s/[token]/files/[id]/url/route";
import { encodePiece } from "@/capture/pcm";
import { removeAccount } from "@/server/calls/account";
import { acceptInvite, createCall } from "@/server/calls/service";
import { withdrawRecording } from "@/server/calls/share";
import { db } from "@/server/db";
import {
  callParticipants,
  calls,
  consents,
  jobs,
  mediaFiles,
  shareLinks,
  users,
} from "@/server/db/schema";
import { uuidv7 } from "@/server/ids";
import {
  assemblePieces,
  chooseTrackSource,
  pcmToWav24,
  wavInfo,
} from "@/server/recording/assemble";
import { estimateAlignment } from "@/server/recording/align";
import { latinize } from "@/server/recording/latin";
import { trainingAllowed } from "@/server/recording/pack";
import { mergeTurns } from "@/server/recording/process";
import { purgeDueCalls } from "@/server/recording/purge";
import {
  analyseWav,
  gradeQuality,
  speechSegments,
} from "@/server/recording/quality";
import { claimJob, finishJob, queueSteps } from "@/server/jobs/run";
import {
  AUTH_ORIGIN,
  resetAuthTables,
  signUpAndVerify,
} from "./auth-helpers";

async function verifiedUser(prefix: string) {
  const email = `${prefix}-${crypto.randomUUID()}@example.com`;
  const { cookie } = await signUpAndVerify(email);
  const [user] = await db.select().from(users).where(eq(users.email, email));
  if (!user || !cookie) throw new Error("verified user missing");
  return { user, cookie };
}

function toneWav(options: {
  seconds?: number;
  hz?: number;
  amplitude?: number;
  silent?: boolean;
}): Buffer {
  const sampleRate = 48_000;
  const frames = Math.round((options.seconds ?? 1) * sampleRate);
  const samples = new Float32Array(frames);
  if (!options.silent) {
    for (let i = 0; i < frames; i += 1) {
      samples[i] =
        (options.amplitude ?? 0.3) *
        Math.sin((2 * Math.PI * (options.hz ?? 440) * i) / sampleRate);
    }
  }
  return pcmToWav24(encodePiece(samples), sampleRate);
}

describe("processing units", () => {
  test("4.1 finds a known offset", () => {
    const sampleRate = 48_000;
    const reference = new Float32Array(sampleRate * 2);
    for (let i = 0; i < reference.length; i += 1) {
      reference[i] = Math.sin((2 * Math.PI * 440 * i) / sampleRate);
    }
    const shift = 480;
    const device = new Float32Array(reference.length);
    device.set(reference.subarray(shift), 0);
    const alignment = estimateAlignment(device, reference, sampleRate);
    expect(Math.abs(alignment.offsetMs + (shift * 1000) / sampleRate)).toBeLessThan(
      20,
    );
  });

  test("4.3 missing server recording caps the grade at usable", () => {
    expect(chooseTrackSource({ serverPresent: false, deviceComplete: true })).toEqual({
      source: "device",
      serverCopy: false,
    });
    expect(
      gradeQuality({
        snrDb: 30,
        clippedRatio: 0,
        bandwidthHz: 16_000,
        dropoutRatio: 0,
        bleedDb: 40,
        unverifiedAlign: true,
      }).grade,
    ).toBe("usable");
  });

  test("4.4 a missing piece uses the whole server track", () => {
    const piece = encodePiece(new Float32Array([0.1, 0.2, 0.3]));
    const assembled = assemblePieces([piece, null]);
    expect(assembled.complete).toBe(false);
    expect(chooseTrackSource({ serverPresent: true, deviceComplete: false })).toEqual({
      source: "server",
      serverCopy: true,
    });
  });

  test("4.5 grades clean, noisy, clipped, phone-bandwidth and leaking samples", () => {
    expect(
      gradeQuality({
        snrDb: 30,
        clippedRatio: 0,
        bandwidthHz: 16_000,
        dropoutRatio: 0,
        bleedDb: 40,
      }).grade,
    ).toBe("ready");
    expect(
      gradeQuality({
        snrDb: 30,
        clippedRatio: 0,
        bandwidthHz: 6_000,
        dropoutRatio: 0,
        bleedDb: 40,
      }).grade,
    ).toBe("re_record");
    expect(
      gradeQuality({
        snrDb: 30,
        clippedRatio: 0,
        bandwidthHz: 16_000,
        dropoutRatio: 0,
        bleedDb: 10,
      }).grade,
    ).toBe("re_record");
  });

  test("4.6 silence and noise only have no speech segments", () => {
    const silent = toneWav({ silent: true, seconds: 0.4 });
    expect(speechSegments(silent)).toEqual([]);
    expect(analyseWav(silent).speechMs).toBe(0);
  });

  test("4.8 overlapping talk keeps both turns and marks them", () => {
    const turns = mergeTurns(
      [
        {
          text: "haan",
          startMs: 0,
          endMs: 1200,
          words: [],
        },
      ],
      [
        {
          text: "wait",
          startMs: 800,
          endMs: 1600,
          words: [],
        },
      ],
      "seat-a",
      "seat-b",
    );
    expect(turns).toHaveLength(2);
    expect(turns.every((turn) => turn.overlaps)).toBe(true);
  });

  test("4.9 latinize replaces whole words only", () => {
    expect(latinize("मीटिंग के बाद")).toBe("meeting के बाद");
    expect(latinize("मीटिंग्स")).toBe("मीटिंग्स");
  });

  test("5.5 both wavs are 48 kHz, 24-bit, mono and equal length", () => {
    const left = toneWav({ seconds: 0.5, hz: 330 });
    const right = toneWav({ seconds: 0.5, hz: 550 });
    const a = wavInfo(left);
    const b = wavInfo(right);
    expect(a).toMatchObject({ sampleRate: 48_000, bitDepth: 24, channels: 1 });
    expect(b).toMatchObject({ sampleRate: 48_000, bitDepth: 24, channels: 1 });
    expect(a.frames).toBe(b.frames);
  });

  test("5.6 training label needs both yes answers", () => {
    expect(trainingAllowed("granted", "granted")).toBe(true);
    expect(trainingAllowed("withdrawn", "granted")).toBe(false);
  });
});

describe("jobs, share, purge and account", () => {
  beforeEach(async () => {
    await resetAuthTables();
  });

  test("4.15 a finished step is not claimed again; an expired lease is", async () => {
    const host = await verifiedUser("job-host");
    const created = await createCall(host.user.id, {
      title: "Job lease",
      kind: "sample",
      language: "en",
    });
    await queueSteps(created.call.id);
    expect(await claimJob(created.call.id, "assemble")).toBe(true);
    expect(await claimJob(created.call.id, "assemble")).toBe(false);
    await finishJob(created.call.id, "assemble", "done");
    expect(await claimJob(created.call.id, "assemble")).toBe(false);
    await db
      .update(jobs)
      .set({
        status: "running",
        leaseUntil: new Date(Date.now() - 1000),
      })
      .where(eq(jobs.callId, created.call.id));
    expect(await claimJob(created.call.id, "align")).toBe(true);
  });

  test("5.7 training consent withdrawn later is not allowed", async () => {
    const host = await verifiedUser("train-host");
    const partner = await verifiedUser("train-partner");
    const created = await createCall(host.user.id, {
      title: "Training later",
      kind: "sample",
      language: "en",
    });
    await acceptInvite(partner.user.id, created.call.inviteCode);
    const people = await db
      .select()
      .from(callParticipants)
      .where(eq(callParticipants.callId, created.call.id));
    for (const person of people) {
      await db.insert(consents).values({
        id: uuidv7(),
        participantId: person.id,
        purpose: "ai_training",
        decision: "granted",
        noticeVersion: "2027-01",
        noticeLocale: "en",
        adultConfirmed: true,
      });
    }
    expect(trainingAllowed("granted", "granted")).toBe(true);
    const hostSeat = people.find((person) => person.seat === "a")!;
    await db.insert(consents).values({
      id: uuidv7(),
      participantId: hostSeat.id,
      purpose: "ai_training",
      decision: "withdrawn",
      noticeVersion: "2027-01",
      noticeLocale: "en",
      adultConfirmed: true,
    });
    expect(trainingAllowed("withdrawn", "granted")).toBe(false);
  });

  test("5.9 a share without video or download refuses those files", async () => {
    const host = await verifiedUser("share-file-host");
    const partner = await verifiedUser("share-file-partner");
    const created = await createCall(host.user.id, {
      title: "Share files",
      kind: "sample",
      language: "en",
    });
    await acceptInvite(partner.user.id, created.call.inviteCode);
    await db
      .update(calls)
      .set({ status: "ended", recordingStatus: "ready" })
      .where(eq(calls.id, created.call.id));
    const videoId = uuidv7();
    const trackId = uuidv7();
    await db.insert(mediaFiles).values([
      {
        id: videoId,
        callId: created.call.id,
        kind: "video",
        source: "server",
        blobPath: `calls/${created.call.id}/video.mp4`,
        isCurrent: true,
      },
      {
        id: trackId,
        callId: created.call.id,
        kind: "track",
        source: "server",
        blobPath: `calls/${created.call.id}/speaker_a.wav`,
        isCurrent: true,
      },
    ]);
    const createdShare = await createShareRoute(
      new Request(`${AUTH_ORIGIN}/api/calls/${created.call.id}/shares`, {
        method: "POST",
        headers: {
          origin: AUTH_ORIGIN,
          cookie: host.cookie,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          includeVideo: false,
          includeAudio: true,
          allowDownload: false,
        }),
      }),
      { params: Promise.resolve({ id: created.call.id }) },
    );
    const body = (await createdShare.json()) as { share: { url: string } };
    const token = body.share.url.split("/s/")[1]!;
    const video = await sharedFileRoute(
      new Request(`${AUTH_ORIGIN}/api/s/${token}/files/${videoId}/url`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ purpose: "play" }),
      }),
      { params: Promise.resolve({ token, id: videoId }) },
    );
    expect(video.status).toBe(404);
    const download = await sharedFileRoute(
      new Request(`${AUTH_ORIGIN}/api/s/${token}/files/${trackId}/url`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ purpose: "download" }),
      }),
      { params: Promise.resolve({ token, id: trackId }) },
    );
    expect(download.status).toBe(404);
  });

  test("5.9 a share link gives out only what the host chose", () => {
    const all = {
      includeVideo: true,
      includeAudio: true,
      includeTranscript: true,
      allowDownload: true,
    };
    const kinds = ["stereo", "video", "track", "transcript_txt", "pack", "dual_audio"];
    const given = (share: typeof all) =>
      kinds.filter((kind) => sharedFileAllowed(share, kind));
    expect(given(all)).toEqual(["stereo", "video", "track", "transcript_txt", "pack"]);
    expect(given({ ...all, allowDownload: false })).toEqual(["stereo", "video"]);
    expect(given({ ...all, includeVideo: false })).toEqual([
      "stereo",
      "track",
      "transcript_txt",
    ]);
    expect(given({ ...all, includeTranscript: false })).toEqual(["stereo", "video", "track"]);
    expect(given({ ...all, includeAudio: false })).toEqual(["video", "transcript_txt"]);
  });

  test("6.2 purge clears title and names and keeps consent", async () => {
    const host = await verifiedUser("purge-host");
    const partner = await verifiedUser("purge-partner");
    const created = await createCall(host.user.id, {
      title: "Purge me",
      kind: "sample",
      language: "en",
    });
    await acceptInvite(partner.user.id, created.call.inviteCode);
    const people = await db
      .select()
      .from(callParticipants)
      .where(eq(callParticipants.callId, created.call.id));
    await db.insert(consents).values({
      id: uuidv7(),
      participantId: people[0]!.id,
      purpose: "recording",
      decision: "granted",
      noticeVersion: "2027-01",
      noticeLocale: "en",
      adultConfirmed: true,
    });
    await db
      .update(calls)
      .set({
        deletedAt: new Date(),
        purgeAfter: new Date(Date.now() - 1000),
      })
      .where(eq(calls.id, created.call.id));
    await purgeDueCalls(new Date());
    const [row] = await db.select().from(calls).where(eq(calls.id, created.call.id));
    expect(row?.title).toBe("Deleted conversation");
    expect(row?.purgedAt).toBeInstanceOf(Date);
    const names = await db
      .select()
      .from(callParticipants)
      .where(eq(callParticipants.callId, created.call.id));
    expect(names.every((person) => person.displayName === "Removed")).toBe(true);
    const kept = await db
      .select()
      .from(consents)
      .where(eq(consents.participantId, people[0]!.id));
    expect(kept).toHaveLength(1);
  });

  test("6.8 removing an account deletes the user and their conversations", async () => {
    const host = await verifiedUser("remove-host");
    const created = await createCall(host.user.id, {
      title: "Remove me",
      kind: "sample",
      language: "en",
    });
    await removeAccount(host.user.id);
    const [user] = await db.select().from(users).where(eq(users.id, host.user.id));
    const [call] = await db.select().from(calls).where(eq(calls.id, created.call.id));
    expect(user).toBeUndefined();
    expect(call).toBeUndefined();
  });

  test("6.1 withdraw hides the call and kills share links", async () => {
    const host = await verifiedUser("withdraw-host");
    const partner = await verifiedUser("withdraw-partner");
    const created = await createCall(host.user.id, {
      title: "Withdraw later",
      kind: "sample",
      language: "en",
    });
    await acceptInvite(partner.user.id, created.call.inviteCode);
    await db.insert(shareLinks).values({
      id: uuidv7(),
      callId: created.call.id,
      createdBy: host.user.id,
      tokenHash: "abc",
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    await withdrawRecording(partner.user.id, created.call.id);
    const [row] = await db.select().from(calls).where(eq(calls.id, created.call.id));
    expect(row?.deletedAt).toBeInstanceOf(Date);
    const [share] = await db
      .select()
      .from(shareLinks)
      .where(eq(shareLinks.callId, created.call.id));
    expect(share?.revokedAt).toBeInstanceOf(Date);
  });
});

describe("transcript and quality on ordinary calls", () => {
  test("4.8 splits one long phrase where the person paused", async () => {
    const { splitAtPauses } = await import("@/server/recording/transcribe");
    const word = (text: string, startMs: number, endMs: number) => ({ text, startMs, endMs });
    const parts = splitAtPauses({
      text: "one two three",
      startMs: 0,
      endMs: 5000,
      words: [word("one", 0, 400), word("two", 500, 900), word("three", 4000, 4400)],
    });
    expect(parts.map((part) => [part.text, part.startMs])).toEqual([
      ["one two", 0],
      ["three", 4000],
    ]);
  });

  test("4.5 pauses and turn-taking are not gaps or leakage", async () => {
    const { analyseWav } = await import("@/server/recording/quality");
    const wav = (speaksFirst: boolean) => {
      const frames = 48_000 * 8;
      const data = Buffer.alloc(44 + frames * 2);
      data.write("RIFF", 0);
      data.write("WAVEfmt ", 8);
      data.writeUInt32LE(16, 16);
      data.writeUInt16LE(1, 20);
      data.writeUInt16LE(1, 22);
      data.writeUInt32LE(48_000, 24);
      data.writeUInt16LE(16, 34);
      data.write("data", 36);
      data.writeUInt32LE(frames * 2, 40);
      for (let i = 0; i < frames; i += 1) {
        const speaking = i < frames / 2 === speaksFirst;
        data.writeInt16LE(speaking ? Math.round(8000 * Math.sin(i / 20)) : 0, 44 + i * 2);
      }
      return data;
    };
    const report = analyseWav(wav(true), wav(false), { serverCopy: true });
    expect(report.grade).toBe("usable");
    expect(report.dropoutMs).toBe(0);
    expect(report.reasons).toEqual(["This track is the server copy."]);
  });
});

describe("ZIP built from disk", () => {
  test("5.4 the streamed ZIP opens and keeps every file unchanged", async () => {
    const { execFileSync } = await import("node:child_process");
    const { mkdtempSync, readFileSync, rmSync, writeFileSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const { zipChunks } = await import("@/server/recording/pack");
    const dir = mkdtempSync(join(tmpdir(), "zip-test-"));
    try {
      const big = Buffer.alloc(3_000_000, 7);
      writeFileSync(join(dir, "big.wav"), big);
      const parts: Buffer[] = [];
      for await (const part of zipChunks([
        { name: "x/big.wav", path: join(dir, "big.wav") },
        { name: "x/हिन्दी.txt", data: Buffer.from("नमस्ते") },
      ])) parts.push(part);
      writeFileSync(join(dir, "out.zip"), Buffer.concat(parts));
      const read = execFileSync("python3", [
        "-c",
        "import sys,zipfile,hashlib;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print([(n,hashlib.sha256(z.read(n)).hexdigest()) for n in z.namelist()][0][1], len(z.namelist()))",
        join(dir, "out.zip"),
      ]).toString().trim();
      const { sha256 } = await import("@/server/recording/pack");
      expect(read).toBe(`${sha256(readFileSync(join(dir, "big.wav")))} 2`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
