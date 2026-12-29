import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { crc32 } from "node:zlib";

export function safePackName(title: string, date: Date): string {
  const day = date.toISOString().slice(0, 10);
  const cleaned = title
    .normalize("NFC")
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\.\.+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 80);
  return `${day}_${cleaned || "conversation"}`;
}

export function trainingAllowed(
  hostTraining: string | null,
  partnerTraining: string | null,
): boolean {
  return hostTraining === "granted" && partnerTraining === "granted";
}

export type ZipSource = { name: string } & ({ data: Buffer } | { path: string });

function contents(file: ZipSource): AsyncIterable<Buffer> | Buffer[] {
  return "path" in file ? createReadStream(file.path, { highWaterMark: 1 << 20 }) : [file.data];
}

export async function hashFile(filePath: string): Promise<string> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(filePath)) hash.update(chunk as Buffer);
  return hash.digest("hex");
}

/** An uncompressed ZIP, one piece at a time. Files are read from disk as they are needed. */
export async function* zipChunks(files: ZipSource[]): AsyncGenerator<Buffer> {
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, "utf8");
    let crc = 0;
    let size = 0;
    for await (const chunk of contents(file)) {
      crc = crc32(chunk, crc);
      size += chunk.length;
    }
    if (offset + size > 0xffff_0000) throw new Error("ZipTooLarge");
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // Names are UTF-8.
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(size, 18);
    local.writeUInt32LE(size, 22);
    local.writeUInt16LE(name.length, 26);
    yield local;
    yield name;
    yield* contents(file);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(size, 20);
    central.writeUInt32LE(size, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += local.length + name.length + size;
  }
  const centralDir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralDir.length, 12);
  end.writeUInt32LE(offset, 16);
  yield centralDir;
  yield end;
}

export function sha256(data: Buffer): string {
  return createHash("sha256").update(data).digest("hex");
}

export function transcriptTxt(
  turns: { displayName: string; startMs: number; text: string }[],
): string {
  return turns
    .map((turn) => {
      const seconds = Math.floor(turn.startMs / 1000);
      const mm = String(Math.floor(seconds / 60)).padStart(2, "0");
      const ss = String(seconds % 60).padStart(2, "0");
      return `[${mm}:${ss}] ${turn.displayName}: ${turn.text}`;
    })
    .join("\n");
}

export function transcriptSrt(
  turns: { startMs: number; endMs: number; displayName: string; text: string }[],
): string {
  const stamp = (ms: number) => {
    const h = Math.floor(ms / 3_600_000);
    const m = Math.floor((ms % 3_600_000) / 60_000);
    const s = Math.floor((ms % 60_000) / 1000);
    const milli = ms % 1000;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(milli).padStart(3, "0")}`;
  };
  return turns
    .map(
      (turn, index) =>
        `${index + 1}\n${stamp(turn.startMs)} --> ${stamp(turn.endMs)}\n${turn.displayName}: ${turn.text}\n`,
    )
    .join("\n");
}

/** Name a person sees in their Downloads folder. */
export function downloadName(
  call: { title: string; seat: string; hostName: string; partnerName: string | null },
  file: { kind: string; blobPath: string },
): string {
  const ext = file.blobPath.split(".").pop() ?? "bin";
  const label = file.blobPath.endsWith("speaker_a.wav")
    ? call.hostName
    : file.blobPath.endsWith("speaker_b.wav")
      ? (call.partnerName ?? "Partner")
      : ({ stereo: "both voices", video: "video", pack: "everything" }[file.kind] ??
        "transcript");
  return `${safePackName(`${call.title} - ${label}`, new Date()).slice(11)}.${ext}`;
}
