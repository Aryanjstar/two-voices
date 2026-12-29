export type Alignment = {
  offsetMs: number;
  driftPpm: number;
  residualMs: number;
};

function gccLag(a: Float32Array, b: Float32Array, maxLag: number): number {
  let best = 0;
  let bestScore = -Infinity;
  for (let lag = -maxLag; lag <= maxLag; lag += 1) {
    let score = 0;
    const start = Math.max(0, lag);
    const end = Math.min(a.length, b.length + lag);
    for (let i = start; i < end; i += 1) {
      score += a[i]! * b[i - lag]!;
    }
    if (score > bestScore) {
      bestScore = score;
      best = lag;
    }
  }
  return best;
}

export function estimateAlignment(
  device: Float32Array,
  reference: Float32Array,
  sampleRate: number,
): Alignment {
  const window = Math.min(device.length, reference.length, sampleRate * 20);
  const maxLag = Math.floor(sampleRate * 0.25);
  const first = gccLag(
    device.subarray(0, window),
    reference.subarray(0, window),
    maxLag,
  );
  const lastStart = Math.max(0, Math.min(device.length, reference.length) - window);
  const last = gccLag(
    device.subarray(lastStart, lastStart + window),
    reference.subarray(lastStart, lastStart + window),
    maxLag,
  );
  const durationSec = Math.max(1, lastStart / sampleRate);
  const driftPpm = ((last - first) / sampleRate / durationSec) * 1_000_000;
  return {
    offsetMs: (first * 1000) / sampleRate,
    driftPpm,
    residualMs: Math.abs(((last - first) * 1000) / sampleRate),
  };
}

export function applyAlignment(
  samples: Float32Array,
  alignment: Alignment,
  sampleRate: number,
): Float32Array {
  const shift = Math.round((alignment.offsetMs / 1000) * sampleRate);
  if (shift === 0) return samples;
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    const src = i + shift;
    out[i] = src >= 0 && src < samples.length ? samples[src]! : 0;
  }
  return out;
}
