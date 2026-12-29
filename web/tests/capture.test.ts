import { describe, expect, test } from "vitest";
import {
  decodePiece,
  encodePiece,
  floatToS24,
  joinPieces,
} from "@/capture/pcm";
import { estimateAlignment } from "@/server/recording/align";
import { gradeQuality } from "@/server/recording/quality";
import {
  safePackName,
  trainingAllowed,
} from "@/server/recording/pack";

describe("on-device pieces", () => {
  test("3.7 24-bit rounding at -1, 0 and 1, and pieces join back", () => {
    expect(floatToS24(-1)).toBe(-8_388_607);
    expect(floatToS24(0)).toBe(0);
    expect(floatToS24(1)).toBe(8_388_607);
    const input = new Float32Array([-1, -0.5, 0, 0.25, 1]);
    const encoded = encodePiece(input);
    const decoded = decodePiece(encoded);
    expect(decoded.length).toBe(input.length);
    const joined = joinPieces([encoded.slice(0, 6), encoded.slice(6)]);
    expect(joined).toEqual(encoded);
  });
});

describe("quality and pack", () => {
  test("4.5 grades clean, noisy, clipped and leaking samples", () => {
    expect(
      gradeQuality({
        snrDb: 30,
        clippedRatio: 0,
        bandwidthHz: 16_000,
        dropoutRatio: 0,
        bleedDb: 40,
      }).grade,
    ).toBe("ready");
    expect(
      gradeQuality({
        snrDb: 18,
        clippedRatio: 0,
        bandwidthHz: 16_000,
        dropoutRatio: 0,
        bleedDb: 40,
      }).grade,
    ).toBe("usable");
    expect(
      gradeQuality({
        snrDb: 8,
        clippedRatio: 0,
        bandwidthHz: 16_000,
        dropoutRatio: 0,
        bleedDb: 40,
      }).grade,
    ).toBe("re_record");
    expect(
      gradeQuality({
        snrDb: 30,
        clippedRatio: 0,
        bandwidthHz: 16_000,
        dropoutRatio: 0,
        bleedDb: 40,
        serverCopy: true,
      }).grade,
    ).toBe("usable");
  });

  test("4.1 finds a known offset", () => {
    const sampleRate = 48_000;
    const reference = new Float32Array(sampleRate);
    for (let i = 0; i < reference.length; i += 1) {
      reference[i] = Math.sin((2 * Math.PI * 440 * i) / sampleRate);
    }
    const shift = 480;
    const device = new Float32Array(reference.length);
    device.set(reference.subarray(shift), 0);
    const alignment = estimateAlignment(device, reference, sampleRate);
    expect(Math.abs(alignment.offsetMs + (shift * 1000) / sampleRate)).toBeLessThan(20);
  });

  test("5.4 safe pack names keep Hindi and drop path marks", () => {
    const name = safePackName('खाना / दिल्ली .. 🍛', new Date("2026-12-29T00:00:00Z"));
    expect(name.startsWith("2026-12-29_")).toBe(true);
    expect(name.includes("/")).toBe(false);
    expect(name.includes("..")).toBe(false);
    expect(name.includes("खाना")).toBe(true);
  });

  test("5.6 training label needs both yes answers", () => {
    expect(trainingAllowed("granted", "granted")).toBe(true);
    expect(trainingAllowed("granted", "declined")).toBe(false);
    expect(trainingAllowed(null, "granted")).toBe(false);
  });
});
