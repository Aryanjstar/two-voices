import { createHash } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/server/db";
import { calls, shareLinks } from "@/server/db/schema";
import { getEnv } from "@/server/env";
import { randomToken, uuidv7 } from "@/server/ids";
import { CallFailure } from "./errors";
import { getCallFor } from "./service";

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export async function createShare(
  userId: string,
  callId: string,
  options?: {
    includeVideo?: boolean;
    includeAudio?: boolean;
    includeTranscript?: boolean;
    allowDownload?: boolean;
    days?: number;
  },
): Promise<{ id: string; url: string; expiresAt: string }> {
  const call = await getCallFor(userId, callId);
  if (!call) throw new CallFailure("NOT_FOUND");
  if (call.seat !== "a") throw new CallFailure("FORBIDDEN", "HOST_ONLY");
  const days = Math.min(30, Math.max(1, options?.days ?? 7));
  const token = randomToken();
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  const id = uuidv7();
  await db.insert(shareLinks).values({
    id,
    callId,
    createdBy: userId,
    tokenHash: hashToken(token),
    includeVideo: options?.includeVideo ?? false,
    includeAudio: options?.includeAudio ?? true,
    includeTranscript: options?.includeTranscript ?? true,
    allowDownload: options?.allowDownload ?? false,
    expiresAt,
  });
  return {
    id,
    url: `${getEnv().APP_URL}/s/${token}`,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function listShares(userId: string, callId: string) {
  const call = await getCallFor(userId, callId);
  if (!call) throw new CallFailure("NOT_FOUND");
  const rows = await db
    .select()
    .from(shareLinks)
    .where(and(eq(shareLinks.callId, callId), isNull(shareLinks.revokedAt)));
  return rows
    .filter((row) => row.expiresAt.getTime() > Date.now())
    .map((row) => ({
      id: row.id,
      includeVideo: row.includeVideo,
      includeAudio: row.includeAudio,
      includeTranscript: row.includeTranscript,
      allowDownload: row.allowDownload,
      expiresAt: row.expiresAt.toISOString(),
      viewCount: row.viewCount,
    }));
}

export async function resolveShare(token: string) {
  const [row] = await db
    .select({
      share: shareLinks,
      call: calls,
    })
    .from(shareLinks)
    .innerJoin(calls, eq(calls.id, shareLinks.callId))
    .where(eq(shareLinks.tokenHash, hashToken(token)));
  if (!row || row.share.revokedAt || row.call.deletedAt) return null;
  if (row.share.expiresAt.getTime() <= Date.now()) return null;
  await db
    .update(shareLinks)
    .set({
      viewCount: row.share.viewCount + 1,
      lastViewedAt: new Date(),
    })
    .where(eq(shareLinks.id, row.share.id));
  return row;
}

/** The one rule for which files a share link gives out. */
export function sharedFileAllowed(
  share: {
    includeVideo: boolean;
    includeAudio: boolean;
    includeTranscript: boolean;
    allowDownload: boolean;
  },
  kind: string,
): boolean {
  if (kind === "video") return share.includeVideo;
  if (kind === "stereo") return share.includeAudio;
  // The rest cannot be played on the page, so they need the download choice.
  if (!share.allowDownload) return false;
  if (kind === "track") return share.includeAudio;
  if (kind.startsWith("transcript")) return share.includeTranscript;
  if (kind === "pack") {
    return share.includeAudio && share.includeVideo && share.includeTranscript;
  }
  return false;
}

export async function revokeShare(userId: string, shareId: string): Promise<void> {
  const [share] = await db
    .select()
    .from(shareLinks)
    .where(eq(shareLinks.id, shareId));
  if (!share) throw new CallFailure("NOT_FOUND");
  const call = await getCallFor(userId, share.callId);
  if (!call) throw new CallFailure("NOT_FOUND");
  if (call.seat !== "a") throw new CallFailure("FORBIDDEN", "HOST_ONLY");
  await db
    .update(shareLinks)
    .set({ revokedAt: new Date() })
    .where(and(eq(shareLinks.id, shareId), isNull(shareLinks.revokedAt)));
}

export async function deleteCall(userId: string, callId: string): Promise<void> {
  const call = await getCallFor(userId, callId);
  if (!call) throw new CallFailure("NOT_FOUND");
  if (call.seat !== "a") throw new CallFailure("FORBIDDEN", "HOST_ONLY");
  const now = new Date();
  await db
    .update(calls)
    .set({
      deletedAt: now,
      purgeAfter: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
      updatedAt: now,
    })
    .where(eq(calls.id, callId));
  await db
    .update(shareLinks)
    .set({ revokedAt: new Date() })
    .where(and(eq(shareLinks.callId, callId), isNull(shareLinks.revokedAt)));
}

export async function withdrawRecording(
  userId: string,
  callId: string,
): Promise<void> {
  const call = await getCallFor(userId, callId);
  if (!call) throw new CallFailure("NOT_FOUND");
  const now = new Date();
  await db
    .update(calls)
    .set({
      deletedAt: now,
      purgeAfter: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
      recordingStatus: "discarded",
      updatedAt: now,
    })
    .where(eq(calls.id, callId));
  await db
    .update(shareLinks)
    .set({ revokedAt: now })
    .where(and(eq(shareLinks.callId, callId), isNull(shareLinks.revokedAt)));
}
