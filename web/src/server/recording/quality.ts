export type Grade = "ready" | "usable" | "re_record";

export type QualityInput = {
  snrDb: number;
  clippedRatio: number;
  bandwidthHz: number;
  dropoutRatio: number;
  bleedDb: number;
  serverCopy?: boolean;
  unverifiedAlign?: boolean;
};

export type QualityResult = {
  grade: Grade;
  reasons: string[];
  speechMs: number;
  snrDb: number;
  clippedRatio: number;
  loudnessLufs: number;
  bandwidthHz: number;
  dropoutMs: number;
  bleedDb: number;
};

const READY = {
  snrDb: 25,
  clippedRatio: 0.0001,
  bandwidthHz: 12_000,
  dropoutRatio: 0.001,
  bleedDb: 30,
};
const USABLE = {
  snrDb: 15,
  clippedRatio: 0.001,
  bandwidthHz: 7_000,
  dropoutRatio: 0.01,
  bleedDb: 15,
};

export function gradeQuality(input: QualityInput): { grade: Grade; reasons: string[] } {
  const reasons: string[] = [];
  let grade: Grade = "ready";
  const fail = (okReady: boolean, okUsable: boolean, reason: string) => {
    if (!okUsable) {
      grade = "re_record";
      reasons.push(reason);
    } else if (!okReady && grade === "ready") {
      grade = "usable";
      reasons.push(reason);
    }
  };
  fail(input.snrDb >= READY.snrDb, input.snrDb >= USABLE.snrDb, "Background noise is high.");
  fail(
    input.clippedRatio <= READY.clippedRatio,
    input.clippedRatio <= USABLE.clippedRatio,
    "Some of the voice is clipped.",
  );
  fail(
    input.bandwidthHz >= READY.bandwidthHz,
    input.bandwidthHz >= USABLE.bandwidthHz,
    "The recording is missing high frequencies.",
  );
  fail(
    input.dropoutRatio <= READY.dropoutRatio,
    input.dropoutRatio <= USABLE.dropoutRatio,
    "There are gaps in the recording.",
  );
  fail(
    input.bleedDb >= READY.bleedDb,
    input.bleedDb >= USABLE.bleedDb,
    "The other person's voice leaks in.",
  );
  if ((input.serverCopy || input.unverifiedAlign) && grade === "ready") {
    grade = "usable";
    reasons.push(
      input.serverCopy
        ? "This track is the server copy."
        : "Alignment could not be verified.",
    );
  }
  if (reasons.length === 0) reasons.push("Clear, no background noise.");
  return { grade, reasons };
}

function readWav(buffer: Buffer): { samples: Float32Array; sampleRate: number } {
  if (buffer.toString("ascii", 0, 4) !== "RIFF") {
    return { samples: new Float32Array(), sampleRate: 48_000 };
  }
  const channels = buffer.readUInt16LE(22);
  const sampleRate = buffer.readUInt32LE(24);
  const bits = buffer.readUInt16LE(34);
  let offset = 12;
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString("ascii", offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    if (id === "data") {
      const data = buffer.subarray(offset + 8, offset + 8 + size);
      const bytes = bits / 8;
      const frames = Math.floor(data.length / (bytes * channels));
      const samples = new Float32Array(frames);
      for (let i = 0; i < frames; i += 1) {
        const at = i * bytes * channels;
        if (bits === 16) samples[i] = data.readInt16LE(at) / 32768;
        else if (bits === 24) {
          let value = data[at]! | (data[at + 1]! << 8) | (data[at + 2]! << 16);
          if (value & 0x800000) value -= 0x1000000;
          samples[i] = value / 8_388_608;
        } else samples[i] = 0;
      }
      return { samples, sampleRate };
    }
    offset += 8 + size + (size % 2);
  }
  return { samples: new Float32Array(), sampleRate };
}

function rms(samples: Float32Array, start: number, end: number): number {
  let sum = 0;
  const last = Math.min(end, samples.length);
  for (let i = start; i < last; i += 1) sum += samples[i]! * samples[i]!;
  return Math.sqrt(sum / Math.max(1, last - start));
}

/** Silence between sentences is normal. A gap is a short cut-out inside speech. */
function missingFrames(
  samples: Float32Array,
  levels: number[],
  window: number,
): number {
  const speaking = (index: number) => (levels[index] ?? 0) > 0.02;
  let missing = 0;
  for (let i = 1; i < levels.length - 1; i += 1) {
    if (levels[i]! > 1e-6 || !speaking(i - 1)) continue;
    let end = i;
    while (end < levels.length && levels[end]! <= 1e-6) end += 1;
    if (end - i <= 10 && speaking(end)) missing += (end - i) * window;
    i = end;
  }
  return Math.min(missing, samples.length);
}

/** How far below the other person their voice sits in this track. */
function leakageDb(own: number[], other: Float32Array, window: number): number {
  const drops: number[] = [];
  for (let i = 0; i < own.length; i += 1) {
    const theirs = rms(other, i * window, (i + 1) * window);
    if (theirs > 0.05) drops.push(20 * Math.log10(theirs / (own[i]! + 1e-6)));
  }
  if (drops.length < 50) return 40;
  drops.sort((a, b) => a - b);
  return Math.min(80, drops[Math.floor(drops.length * 0.8)]!);
}

export function analyseWav(
  wav: Buffer,
  other?: Buffer,
  options?: { serverCopy?: boolean },
): QualityResult {
  const { samples, sampleRate } = readWav(wav);
  const window = Math.max(1, Math.floor(sampleRate * 0.02));
  let speech = 0;
  let noise = 0;
  let speechN = 0;
  let noiseN = 0;
  let clipped = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const value = Math.abs(samples[i]!);
    if (value >= 0.999) clipped += 1;
    if (value > peak) peak = value;
  }
  const levels: number[] = [];
  for (let start = 0; start < samples.length; start += window) {
    const level = rms(samples, start, start + window);
    levels.push(level);
    if (level > 0.02) {
      speech += level;
      speechN += 1;
    } else {
      noise += level;
      noiseN += 1;
    }
  }
  const speechRms = speechN ? speech / speechN : 0;
  const noiseRms = noiseN ? noise / noiseN : 1e-6;
  const snrDb = 20 * Math.log10((speechRms + 1e-9) / (noiseRms + 1e-9));
  const clippedRatio = samples.length ? clipped / samples.length : 0;
  const zeros = missingFrames(samples, levels, window);
  const dropoutRatio = samples.length ? zeros / samples.length : 0;
  const bandwidthHz = peak > 0.01 ? Math.min(sampleRate / 2, 16_000) : 0;
  let bleedDb = 40;
  if (other) {
    bleedDb = leakageDb(levels, readWav(other).samples, window);
  }
  const graded = gradeQuality({
    snrDb,
    clippedRatio,
    bandwidthHz,
    dropoutRatio,
    bleedDb,
    serverCopy: options?.serverCopy,
  });
  return {
    ...graded,
    speechMs: Math.round((speechN * window * 1000) / sampleRate),
    snrDb: Math.round(snrDb),
    clippedRatio: Math.round(clippedRatio * 1_000_000),
    loudnessLufs: Math.round(20 * Math.log10(speechRms + 1e-9)),
    bandwidthHz,
    dropoutMs: Math.round((zeros * 1000) / sampleRate),
    bleedDb: Math.round(bleedDb),
  };
}

export function speechSegments(
  wav: Buffer,
): { startMs: number; endMs: number }[] {
  const { samples, sampleRate } = readWav(wav);
  const window = Math.max(1, Math.floor(sampleRate * 0.03));
  const segments: { startMs: number; endMs: number }[] = [];
  let open: number | null = null;
  for (let start = 0; start < samples.length; start += window) {
    const speaking = rms(samples, start, start + window) > 0.02;
    const ms = Math.round((start * 1000) / sampleRate);
    if (speaking && open === null) open = ms;
    if (!speaking && open !== null) {
      segments.push({ startMs: open, endMs: ms });
      open = null;
    }
  }
  if (open !== null) {
    segments.push({
      startMs: open,
      endMs: Math.round((samples.length * 1000) / sampleRate),
    });
  }
  return segments;
}
