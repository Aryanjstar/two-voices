import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/server/db";
import { withLock } from "@/server/db/lock";
import {
  callParticipants,
  calls,
  consents,
  mediaFiles,
  qualityReports,
  serverRecordings,
  transcriptTurns,
  transcripts,
} from "@/server/db/schema";
import { uuidv7 } from "@/server/ids";
import { finishJob, queueSteps } from "@/server/jobs/run";
import { log } from "@/server/log";
import {
  downloadBlobToFile,
  uploadBlob,
  uploadBlobFile,
  uploadBlobStream,
} from "@/server/storage/blob";
import { latinize } from "./latin";
import {
  hashFile,
  safePackName,
  sha256,
  trainingAllowed,
  transcriptSrt,
  transcriptTxt,
  zipChunks,
  type ZipSource,
} from "./pack";
import { analyseWav, speechSegments } from "./quality";
import { transcribeFile, type TranscriptPhrase } from "./transcribe";

const execFileAsync = promisify(execFile);

async function runFfmpeg(args: string[]): Promise<void> {
  await execFileAsync("ffmpeg", ["-y", ...args], { timeout: 600_000 });
}

export function mergeTurns(
  left: TranscriptPhrase[],
  right: TranscriptPhrase[],
  seatA: string,
  seatB: string,
) {
  const turns = [
    ...left.map((phrase) => ({
      ...phrase,
      text: latinize(phrase.text),
      participantId: seatA,
    })),
    ...right.map((phrase) => ({
      ...phrase,
      text: latinize(phrase.text),
      participantId: seatB,
    })),
  ].sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  return turns.map((turn, idx) => ({
    ...turn,
    idx,
    overlaps: turns.some(
      (other, otherIdx) =>
        otherIdx !== idx &&
        other.participantId !== turn.participantId &&
        other.startMs < turn.endMs &&
        turn.startMs < other.endMs,
    ),
  }));
}

async function retryTranscript(
  callId: string,
  language: string,
  seatA: string,
  seatB: string,
  files: { kind: string; blobPath: string; participantId: string | null }[],
): Promise<void> {
  const left = files.find((file) => file.kind === "track" && file.participantId === seatA);
  const right = files.find((file) => file.kind === "track" && file.participantId === seatB);
  if (!left || !right) return;
  const dir = await mkdtemp(path.join(tmpdir(), "two-voices-"));
  try {
    const leftPath = path.join(dir, "a.wav");
    const rightPath = path.join(dir, "b.wav");
    await downloadBlobToFile(left.blobPath, leftPath);
    await downloadBlobToFile(right.blobPath, rightPath);
    const [leftTurns, rightTurns] = await Promise.all([
      transcribeFile(leftPath, language),
      transcribeFile(rightPath, language),
    ]);
    const turns = mergeTurns(leftTurns, rightTurns, seatA, seatB);
    const transcriptId = uuidv7();
    await db
      .update(transcripts)
      .set({ isCurrent: false })
      .where(eq(transcripts.callId, callId));
    await db.insert(transcripts).values({
      id: transcriptId,
      callId,
      version: 2,
      engine: "azure-speech",
      model: "mai-transcribe-2",
      status: "ready",
      isCurrent: true,
    });
    if (turns.length > 0) {
      await db.insert(transcriptTurns).values(
        turns.map((turn) => ({
          transcriptId,
          idx: turn.idx,
          participantId: turn.participantId,
          startMs: turn.startMs,
          endMs: turn.endMs,
          text: turn.text,
          words: turn.words,
          overlaps: turn.overlaps,
        })),
      );
    }
    await db
      .update(calls)
      .set({ recordingStatus: "ready", updatedAt: new Date() })
      .where(eq(calls.id, callId));
    log("call.processed", { call_id: callId });
  } catch (error) {
    await db
      .update(calls)
      .set({ recordingStatus: "partial", updatedAt: new Date() })
      .where(eq(calls.id, callId));
    log("transcript.failed", {
      call_id: callId,
      error_code: error instanceof Error ? error.message.slice(0, 64) : "error",
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// Each copy of the app prepares one call at a time. Long recordings are large,
// so several ending together wait their turn instead of filling the memory.
const queued = new Map<string, Promise<void>>();
let tail: Promise<void> = Promise.resolve();

export async function processCall(callId: string): Promise<void> {
  const waiting = queued.get(callId);
  if (waiting) return waiting;
  const run = tail.then(async () => {
    await withLock(`process:${callId}`, () => processOnce(callId));
  });
  tail = run.catch(() => undefined);
  const tracked = run.finally(() => queued.delete(callId));
  queued.set(callId, tracked);
  return tracked;
}

async function processOnce(callId: string): Promise<void> {
  const [call] = await db.select().from(calls).where(eq(calls.id, callId));
  if (!call) return;
  if (call.recordingStatus !== "processing" && call.recordingStatus !== "uploading") {
    return;
  }

  const recordings = await db
    .select()
    .from(serverRecordings)
    .where(eq(serverRecordings.callId, callId));
  const audio = recordings.find(
    (row) => row.kind === "dual_audio" && row.status === "complete",
  );
  if (!audio) return;

  const people = await db
    .select()
    .from(callParticipants)
    .where(eq(callParticipants.callId, callId));
  const seatA = people.find((person) => person.seat === "a");
  const seatB = people.find((person) => person.seat === "b");
  if (!seatA || !seatB) return;

  await db
    .update(calls)
    .set({ recordingStatus: "processing", updatedAt: new Date() })
    .where(eq(calls.id, callId));

  const existingFiles = await db
    .select()
    .from(mediaFiles)
    .where(eq(mediaFiles.callId, callId));
  if (existingFiles.length > 0) {
    await db
      .update(mediaFiles)
      .set({ isCurrent: true })
      .where(eq(mediaFiles.callId, callId));
    await retryTranscript(callId, call.language, seatA.id, seatB.id, existingFiles);
    return;
  }

  const dir = await mkdtemp(path.join(tmpdir(), "two-voices-"));
  try {
    const oggPath = path.join(dir, "dual.ogg");
    const leftPath = path.join(dir, "a.wav");
    const rightPath = path.join(dir, "b.wav");
    const stereoPath = path.join(dir, "stereo.wav");
    await downloadBlobToFile(audio.blobPath, oggPath);
    await runFfmpeg([
      "-i",
      oggPath,
      "-filter_complex",
      "[0:a]channelsplit=channel_layout=stereo[l][r]",
      "-map",
      "[l]",
      "-ar",
      "48000",
      "-c:a",
      "pcm_s24le",
      leftPath,
      "-map",
      "[r]",
      "-ar",
      "48000",
      "-c:a",
      "pcm_s24le",
      rightPath,
    ]);
    await runFfmpeg([
      "-i",
      oggPath,
      "-ar",
      "48000",
      "-c:a",
      "pcm_s24le",
      stereoPath,
    ]);

    const leftWav = await readFile(leftPath);
    const rightWav = await readFile(rightPath);
    const stereoHash = await hashFile(stereoPath);
    const leftBlob = `calls/${callId}/speaker_a.wav`;
    const rightBlob = `calls/${callId}/speaker_b.wav`;
    const stereoBlob = `calls/${callId}/conversation_stereo.wav`;
    await uploadBlobFile(leftBlob, leftPath, "audio/wav");
    await uploadBlobFile(rightBlob, rightPath, "audio/wav");
    await uploadBlobFile(stereoBlob, stereoPath, "audio/wav");

    const video = recordings.find(
      (row) => row.kind === "video" && row.status === "complete",
    );

    const files = [
      {
        participantId: seatA.id,
        kind: "track",
        source: "server",
        blobPath: leftBlob,
        bytes: leftWav.length,
      },
      {
        participantId: seatB.id,
        kind: "track",
        source: "server",
        blobPath: rightBlob,
        bytes: rightWav.length,
      },
      {
        participantId: null,
        kind: "stereo",
        source: "server",
        blobPath: stereoBlob,
        bytes: (await stat(stereoPath)).size,
      },
      {
        participantId: null,
        kind: "dual_audio",
        source: "server",
        blobPath: audio.blobPath,
        bytes: null,
      },
    ];
    if (video) {
      files.push({
        participantId: null,
        kind: "video",
        source: "server",
        blobPath: video.blobPath,
        bytes: null,
      });
    }
    await db
      .update(mediaFiles)
      .set({ isCurrent: false })
      .where(eq(mediaFiles.callId, callId));
    for (const file of files) {
      await db.insert(mediaFiles).values({
        id: uuidv7(),
        callId,
        participantId: file.participantId,
        kind: file.kind,
        source: file.source,
        blobPath: file.blobPath,
        bytes: file.bytes,
        sampleRate: file.kind === "video" ? null : 48000,
        bitDepth: file.kind === "video" ? null : 24,
        sha256:
          file.kind === "track" && file.participantId === seatA.id
            ? sha256(leftWav)
            : file.kind === "track"
              ? sha256(rightWav)
              : file.kind === "stereo"
                ? stereoHash
                : null,
        isCurrent: true,
      });
    }

    await queueSteps(callId);
    await finishJob(callId, "assemble", "done");
    await finishJob(callId, "align", "done");

    const leftQuality = analyseWav(leftWav, rightWav, { serverCopy: true });
    const rightQuality = analyseWav(rightWav, leftWav, { serverCopy: true });
    for (const [participantId, report] of [
      [seatA.id, leftQuality],
      [seatB.id, rightQuality],
    ] as const) {
      await db
        .insert(qualityReports)
        .values({
          participantId,
          grade: report.grade,
          reasons: report.reasons,
          speechMs: report.speechMs,
          snrDb: report.snrDb,
          clippedRatio: report.clippedRatio,
          loudnessLufs: report.loudnessLufs,
          bandwidthHz: report.bandwidthHz,
          dropoutMs: report.dropoutMs,
          bleedDb: report.bleedDb,
          analyserVersion: "web-1",
        })
        .onConflictDoUpdate({
          target: qualityReports.participantId,
          set: {
            grade: report.grade,
            reasons: report.reasons,
            speechMs: report.speechMs,
            snrDb: report.snrDb,
            clippedRatio: report.clippedRatio,
            loudnessLufs: report.loudnessLufs,
            bandwidthHz: report.bandwidthHz,
            dropoutMs: report.dropoutMs,
            bleedDb: report.bleedDb,
            analyserVersion: "web-1",
            createdAt: new Date(),
          },
        });
    }
    await finishJob(callId, "analyse", "done");
    await finishJob(callId, "publish_audio", "done");

    let transcriptStatus: "ready" | "failed" = "ready";
    let turns: ReturnType<typeof mergeTurns> = [];
    try {
      const [left, right] = await Promise.all([
        transcribeFile(leftPath, call.language),
        transcribeFile(rightPath, call.language),
      ]);
      turns = mergeTurns(left, right, seatA.id, seatB.id);
    } catch (error) {
      transcriptStatus = "failed";
      const message = error instanceof Error ? error.message : "error";
      console.error("transcript.failed", callId, message);
      log("transcript.failed", {
        call_id: callId,
        error_code: message.slice(0, 64),
      });
    }

    const transcriptId = uuidv7();
    await db
      .update(transcripts)
      .set({ isCurrent: false })
      .where(eq(transcripts.callId, callId));
    await db.insert(transcripts).values({
      id: transcriptId,
      callId,
      version: 1,
      engine: "azure-speech",
      model: "mai-transcribe-2",
      status: transcriptStatus,
      isCurrent: true,
    });
    if (turns.length > 0) {
      await db.insert(transcriptTurns).values(
        turns.map((turn) => ({
          transcriptId,
          idx: turn.idx,
          participantId: turn.participantId,
          startMs: turn.startMs,
          endMs: turn.endMs,
          text: turn.text,
          words: turn.words,
          overlaps: turn.overlaps,
        })),
      );
    }
    await finishJob(
      callId,
      "transcribe",
      transcriptStatus === "ready" ? "done" : "failed",
      transcriptStatus === "ready" ? undefined : "transcript",
    );

    const namedTurns = turns.map((turn) => ({
      ...turn,
      displayName:
        turn.participantId === seatA.id ? seatA.displayName : seatB.displayName,
    }));
    const txt = Buffer.from(transcriptTxt(namedTurns), "utf8");
    const srt = Buffer.from(transcriptSrt(namedTurns), "utf8");
    const json = Buffer.from(JSON.stringify({ turns: namedTurns }, null, 2), "utf8");
    const segments = Buffer.from(
      JSON.stringify(
        {
          a: speechSegments(leftWav),
          b: speechSegments(rightWav),
        },
        null,
        2,
      ),
      "utf8",
    );
    const qualityJson = Buffer.from(
      JSON.stringify({ a: leftQuality, b: rightQuality }, null, 2),
      "utf8",
    );
    const latestTraining = async (participantId: string) => {
      const [row] = await db
        .select()
        .from(consents)
        .where(
          and(
            eq(consents.participantId, participantId),
            eq(consents.purpose, "ai_training"),
          ),
        )
        .orderBy(desc(consents.decidedAt))
        .limit(1);
      return row?.decision ?? null;
    };
    const allowed = trainingAllowed(
      await latestTraining(seatA.id),
      await latestTraining(seatB.id),
    );
    const folder = safePackName(call.title, call.endedAt ?? new Date());
    const packLabel = allowed ? folder : `${folder}_NOT_FOR_TRAINING`;
    const manifest = Buffer.from(
      JSON.stringify(
        {
          title: call.title,
          language: call.language,
          training: allowed ? "allowed" : "NOT FOR TRAINING",
          files: {
            speaker_a: sha256(leftWav),
            speaker_b: sha256(rightWav),
            stereo: stereoHash,
          },
        },
        null,
        2,
      ),
      "utf8",
    );
    const zipFiles: ZipSource[] = [
      { name: `${packLabel}/speaker_a.wav`, path: leftPath },
      { name: `${packLabel}/speaker_b.wav`, path: rightPath },
      { name: `${packLabel}/conversation_stereo.wav`, path: stereoPath },
      { name: `${packLabel}/transcript.txt`, data: txt },
      { name: `${packLabel}/transcript.srt`, data: srt },
      { name: `${packLabel}/transcript.json`, data: json },
      { name: `${packLabel}/speech_segments.json`, data: segments },
      { name: `${packLabel}/quality.json`, data: qualityJson },
      { name: `${packLabel}/manifest.json`, data: manifest },
    ];
    if (video) {
      const videoPath = path.join(dir, "video.mp4");
      await downloadBlobToFile(video.blobPath, videoPath);
      zipFiles.push({ name: `${packLabel}/conversation.mp4`, path: videoPath });
    }
    const extras = [
      { kind: "transcript_txt", blobPath: `calls/${callId}/transcript.txt`, data: txt, type: "text/plain" },
      { kind: "transcript_srt", blobPath: `calls/${callId}/transcript.srt`, data: srt, type: "text/plain" },
      { kind: "transcript_json", blobPath: `calls/${callId}/transcript.json`, data: json, type: "application/json" },
    ];
    for (const extra of extras) {
      await uploadBlob(extra.blobPath, extra.data, extra.type);
      await db.insert(mediaFiles).values({
        id: uuidv7(),
        callId,
        participantId: null,
        kind: extra.kind,
        source: "server",
        blobPath: extra.blobPath,
        bytes: extra.data.length,
        sha256: sha256(extra.data),
        isCurrent: true,
      });
    }
    // The ZIP goes to storage as it is built, so its size never sits in memory.
    const packPath = `calls/${callId}/${packLabel}.zip`;
    const pack = await uploadBlobStream(packPath, zipChunks(zipFiles), "application/zip");
    await db.insert(mediaFiles).values({
      id: uuidv7(),
      callId,
      participantId: null,
      kind: "pack",
      source: "server",
      blobPath: packPath,
      bytes: pack.bytes,
      sha256: pack.sha256,
      isCurrent: true,
    });
    await finishJob(callId, "package", "done");

    await db
      .update(calls)
      .set({
        recordingStatus: transcriptStatus === "ready" ? "ready" : "partial",
        updatedAt: new Date(),
      })
      .where(eq(calls.id, callId));
    log("call.processed", { call_id: callId });
  } catch (error) {
    const kept = await db
      .select({ id: mediaFiles.id })
      .from(mediaFiles)
      .where(eq(mediaFiles.callId, callId));
    if (kept.length > 0) {
      await db
        .update(mediaFiles)
        .set({ isCurrent: true })
        .where(eq(mediaFiles.callId, callId));
      await db
        .update(calls)
        .set({ recordingStatus: "ready", updatedAt: new Date() })
        .where(eq(calls.id, callId));
    } else {
      await db
        .update(calls)
        .set({ recordingStatus: "failed", updatedAt: new Date() })
        .where(eq(calls.id, callId));
    }
    log("call.process_failed", {
      call_id: callId,
      error_code: error instanceof Error ? error.name : "error",
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
