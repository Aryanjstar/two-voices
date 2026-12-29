const ROOT = "two-voices-takes";

async function rootDir(): Promise<FileSystemDirectoryHandle> {
  const storage = await navigator.storage.getDirectory();
  return storage.getDirectoryHandle(ROOT, { create: true });
}

async function takeDir(
  userId: string,
  takeId: string,
  create: boolean,
): Promise<FileSystemDirectoryHandle> {
  const root = await rootDir();
  const user = await root.getDirectoryHandle(userId, { create });
  return user.getDirectoryHandle(takeId, { create });
}

export async function writePiece(
  userId: string,
  takeId: string,
  seq: number,
  bytes: Uint8Array,
): Promise<void> {
  const dir = await takeDir(userId, takeId, true);
  const file = await dir.getFileHandle(String(seq), { create: true });
  const writable = await file.createWritable();
  await writable.write(bytes.slice());
  await writable.close();
}

export async function readPiece(
  userId: string,
  takeId: string,
  seq: number,
): Promise<Uint8Array | null> {
  try {
    const dir = await takeDir(userId, takeId, false);
    const file = await dir.getFileHandle(String(seq));
    const blob = await file.getFile();
    return new Uint8Array(await blob.arrayBuffer());
  } catch {
    return null;
  }
}

export async function deletePiece(
  userId: string,
  takeId: string,
  seq: number,
): Promise<void> {
  try {
    const dir = await takeDir(userId, takeId, false);
    await dir.removeEntry(String(seq));
  } catch {
    // Already gone.
  }
}

export async function listTakes(userId: string): Promise<string[]> {
  try {
    const root = await rootDir();
    const user = await root.getDirectoryHandle(userId);
    const ids: string[] = [];
    for await (const [name, handle] of user.entries()) {
      if (handle.kind === "directory") ids.push(name);
    }
    return ids;
  } catch {
    return [];
  }
}

export async function listPieces(
  userId: string,
  takeId: string,
): Promise<number[]> {
  try {
    const dir = await takeDir(userId, takeId, false);
    const seqs: number[] = [];
    for await (const [name] of dir.entries()) {
      const seq = Number(name);
      if (Number.isInteger(seq)) seqs.push(seq);
    }
    return seqs.sort((a, b) => a - b);
  } catch {
    return [];
  }
}

export async function clearTake(userId: string, takeId: string): Promise<void> {
  try {
    const root = await rootDir();
    const user = await root.getDirectoryHandle(userId);
    await user.removeEntry(takeId, { recursive: true });
  } catch {
    // Already gone.
  }
}

export async function clearOtherUsers(userId: string): Promise<void> {
  try {
    const root = await rootDir();
    for await (const [name] of root.entries()) {
      if (name !== userId) {
        await root.removeEntry(name, { recursive: true });
      }
    }
  } catch {
    // Storage may be unavailable.
  }
}
