import { createHash } from "node:crypto";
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

export function buildZip(
  files: { name: string; data: Buffer }[],
): Buffer {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name, "utf8");
    const crc = crc32(file.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(file.data.length, 18);
    local.writeUInt32LE(file.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    locals.push(local, name, file.data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(file.data.length, 20);
    central.writeUInt32LE(file.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centrals.push(Buffer.concat([central, name]));
    offset += local.length + name.length + file.data.length;
  }
  const centralDir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralDir.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...locals, centralDir, end]);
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
