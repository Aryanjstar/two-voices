export const SAMPLE_RATE = 48_000;
export const PIECE_FRAMES = 240_000;
export const BYTES_PER_FRAME = 3;

export function floatToS24(sample: number): number {
  const clipped = Math.max(-1, Math.min(1, sample));
  return Math.round(clipped * 8_388_607);
}

export function writeS24le(target: Uint8Array, offset: number, sample: number): void {
  let value = floatToS24(sample);
  if (value < 0) value += 0x1000000;
  target[offset] = value & 0xff;
  target[offset + 1] = (value >> 8) & 0xff;
  target[offset + 2] = (value >> 16) & 0xff;
}

export function readS24le(source: Uint8Array, offset: number): number {
  let value =
    source[offset]! | (source[offset + 1]! << 8) | (source[offset + 2]! << 16);
  if (value & 0x800000) value -= 0x1000000;
  return value;
}

export function encodePiece(samples: Float32Array): Uint8Array {
  const out = new Uint8Array(samples.length * BYTES_PER_FRAME);
  for (let i = 0; i < samples.length; i += 1) {
    writeS24le(out, i * BYTES_PER_FRAME, samples[i] ?? 0);
  }
  return out;
}

export function decodePiece(bytes: Uint8Array): Float32Array {
  const frames = Math.floor(bytes.length / BYTES_PER_FRAME);
  const out = new Float32Array(frames);
  for (let i = 0; i < frames; i += 1) {
    out[i] = readS24le(bytes, i * BYTES_PER_FRAME) / 8_388_607;
  }
  return out;
}

export function joinPieces(pieces: Uint8Array[]): Uint8Array {
  const total = pieces.reduce((sum, piece) => sum + piece.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const piece of pieces) {
    out.set(piece, offset);
    offset += piece.length;
  }
  return out;
}

export function wavHeader(frameCount: number, channels = 1, bitDepth = 24): Uint8Array {
  const bytesPerSample = bitDepth / 8;
  const dataBytes = frameCount * channels * bytesPerSample;
  const buffer = new ArrayBuffer(44);
  const view = new DataView(buffer);
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * channels * bytesPerSample, true);
  view.setUint16(32, channels * bytesPerSample, true);
  view.setUint16(34, bitDepth, true);
  write(36, "data");
  view.setUint32(40, dataBytes, true);
  return new Uint8Array(buffer);
}
