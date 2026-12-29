import { BYTES_PER_FRAME, SAMPLE_RATE } from "@/capture/pcm";

export function assemblePieces(
  pieces: Array<Uint8Array | null>,
): { pcm: Uint8Array; complete: boolean } {
  const complete = pieces.length > 0 && pieces.every((piece) => piece !== null);
  const frames = pieces.reduce(
    (sum, piece) => sum + (piece ? Math.floor(piece.length / BYTES_PER_FRAME) : 0),
    0,
  );
  const pcm = new Uint8Array(frames * BYTES_PER_FRAME);
  let offset = 0;
  for (const piece of pieces) {
    if (!piece) continue;
    pcm.set(piece, offset);
    offset += piece.length;
  }
  return { pcm, complete };
}

export function chooseTrackSource(options: {
  serverPresent: boolean;
  deviceComplete: boolean;
}): { source: "device" | "server"; serverCopy: boolean } {
  if (options.deviceComplete) {
    return { source: "device", serverCopy: false };
  }
  if (options.serverPresent) {
    return { source: "server", serverCopy: true };
  }
  return { source: "device", serverCopy: true };
}

export function pcmToWav24(
  pcm: Uint8Array,
  sampleRate = SAMPLE_RATE,
): Buffer {
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 3, 28);
  header.writeUInt16LE(3, 32);
  header.writeUInt16LE(24, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, Buffer.from(pcm)]);
}

export function wavInfo(wav: Buffer): {
  sampleRate: number;
  bitDepth: number;
  channels: number;
  frames: number;
} {
  const channels = wav.readUInt16LE(22);
  const sampleRate = wav.readUInt32LE(24);
  const bitDepth = wav.readUInt16LE(34);
  const dataBytes = wav.readUInt32LE(40);
  const frames = Math.floor(dataBytes / ((bitDepth / 8) * channels));
  return { sampleRate, bitDepth, channels, frames };
}
