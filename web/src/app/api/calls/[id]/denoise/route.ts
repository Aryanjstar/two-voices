import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { and, eq } from "drizzle-orm";
import { getCallFor } from "@/server/calls/service";
import { apiError } from "@/server/api-error";
import { db } from "@/server/db";
import { mediaFiles } from "@/server/db/schema";
import {
  failureResponse,
  requireSameOrigin,
  requireVerifiedRequest,
} from "@/server/http";
import { uuidv7 } from "@/server/ids";
import { downloadBlob, uploadBlob } from "@/server/storage/blob";
import { sha256 } from "@/server/recording/pack";

const execFileAsync = promisify(execFile);

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    requireSameOrigin(request);
    const user = await requireVerifiedRequest(request);
    const { id } = await context.params;
    const call = await getCallFor(user.id, id);
    if (!call) return apiError("NOT_FOUND");
    const tracks = await db
      .select()
      .from(mediaFiles)
      .where(
        and(
          eq(mediaFiles.callId, id),
          eq(mediaFiles.kind, "track"),
          eq(mediaFiles.isCurrent, true),
        ),
      );
    const dir = await mkdtemp(path.join(tmpdir(), "denoise-"));
    try {
      for (const track of tracks) {
        const original = await downloadBlob(track.blobPath);
        const before = sha256(original);
        const input = path.join(dir, `${track.id}.wav`);
        const output = path.join(dir, `${track.id}-denoised.wav`);
        await writeFile(input, original);
        await execFileAsync("ffmpeg", [
          "-y",
          "-i",
          input,
          "-af",
          "afftdn",
          "-c:a",
          "pcm_s24le",
          output,
        ]);
        const denoised = await readFile(output);
        const blobPath = `calls/${id}/denoised-${track.participantId}.wav`;
        await uploadBlob(blobPath, denoised, "audio/wav");
        await db.insert(mediaFiles).values({
          id: uuidv7(),
          callId: id,
          participantId: track.participantId,
          kind: "denoised",
          source: track.source,
          blobPath,
          bytes: denoised.length,
          sampleRate: 48_000,
          bitDepth: 24,
          sha256: sha256(denoised),
          isCurrent: true,
        });
        const again = await downloadBlob(track.blobPath);
        if (sha256(again) !== before) {
          throw new Error("original changed");
        }
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
    return Response.json({ ok: true });
  } catch (error) {
    return failureResponse(error);
  }
}
