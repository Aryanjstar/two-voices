import { clearOtherUsers, deletePiece, listPieces, listTakes, readPiece } from "./store";

type UploadUrl = { seq: number; url: string; blobPath: string };

async function sha256(bytes: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", bytes.slice());
  return [...new Uint8Array(hash)]
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
}

export async function openTake(callId: string): Promise<{ takeId: string }> {
  const response = await fetch(`/api/calls/${callId}/takes`, { method: "POST" });
  if (!response.ok) throw new Error("Could not open a take.");
  return (await response.json()) as { takeId: string };
}

export async function uploadPending(
  userId: string,
  takeId: string,
  pause: boolean,
): Promise<number> {
  if (pause) return 0;
  const seqs = await listPieces(userId, takeId);
  if (seqs.length === 0) return 0;
  const response = await fetch(`/api/takes/${takeId}/upload-urls`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ seqs: seqs.slice(0, 20) }),
  });
  if (!response.ok) return 0;
  const body = (await response.json()) as { urls: UploadUrl[] };
  let uploaded = 0;
  for (const item of body.urls) {
    const bytes = await readPiece(userId, takeId, item.seq);
    if (!bytes) continue;
    const put = await fetch(item.url, {
      method: "PUT",
      headers: {
        "x-ms-blob-type": "BlockBlob",
        "content-type": "application/octet-stream",
      },
      body: bytes.slice(),
    });
    if (!put.ok) continue;
    const confirm = await fetch(`/api/takes/${takeId}/chunks`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        seq: item.seq,
        firstFrame: item.seq * 240_000,
        frameCount: bytes.length / 3,
        bytes: bytes.length,
        sha256: await sha256(bytes),
        blobPath: item.blobPath,
      }),
    });
    if (confirm.ok) {
      await deletePiece(userId, takeId, item.seq);
      uploaded += 1;
    }
  }
  return uploaded;
}

export async function closeTake(
  takeId: string,
  chunkCount: number,
  frameCount: number,
): Promise<void> {
  await fetch(`/api/takes/${takeId}/close`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chunkCount, frameCount }),
  });
}

export async function resumeUploads(userId: string): Promise<void> {
  await clearOtherUsers(userId);
  const takes = await listTakes(userId);
  for (const takeId of takes) {
    await uploadPending(userId, takeId, false);
  }
}
