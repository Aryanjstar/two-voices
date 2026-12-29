import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";
import { getEnv } from "@/server/env";
import { speechToken } from "@/server/storage/blob";

const execFileAsync = promisify(execFile);

export type TranscriptWord = {
  text: string;
  startMs: number;
  endMs: number;
};

export type TranscriptPhrase = {
  text: string;
  startMs: number;
  endMs: number;
  words: TranscriptWord[];
};

type SpeechWord = {
  text?: string;
  offsetMilliseconds?: number;
  durationMilliseconds?: number;
};

type SpeechPhrase = {
  text?: string;
  offsetMilliseconds?: number;
  durationMilliseconds?: number;
  words?: SpeechWord[];
};

type SpeechResponse = {
  phrases?: SpeechPhrase[];
  combinedPhrases?: { text?: string }[];
};

function localesFor(language: string): string[] {
  if (language === "en") return ["en-IN"];
  if (language === "hi") return ["hi-IN"];
  return ["hi-IN", "en-IN"];
}

export async function transcribeFile(
  filePath: string,
  language: string,
): Promise<TranscriptPhrase[]> {
  const endpoint = getEnv().SPEECH_ENDPOINT;
  if (!endpoint) throw new Error("SPEECH_ENDPOINT is not configured");
  const token = await speechToken();
  // Speech models work at 16 kHz. The small copy keeps long calls quick to send.
  const smallPath = `${filePath}.16k.wav`;
  await execFileAsync("ffmpeg", [
    "-y", "-i", filePath, "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", smallPath,
  ], { timeout: 120_000 });
  const audio = await readFile(smallPath);
  const definition = {
    locales: localesFor(language),
    enhancedMode: {
      enabled: true,
      model: "mai-transcribe-2",
      modelOptions: { timestamps: "word" },
    },
  };

  const url = `${endpoint.replace(/\/$/, "")}/speechtotext/transcriptions:transcribe?api-version=2025-10-15`;
  const send = async (bodyDef: unknown) => {
    const form = new FormData();
    form.set("audio", new Blob([new Uint8Array(audio)]), "audio.wav");
    form.set("definition", JSON.stringify(bodyDef));
    return fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
  };
  let response = await send(definition);
  if (!response.ok) {
    response = await send({
      ...definition,
      enhancedMode: { ...definition.enhancedMode, model: "mai-transcribe-2.5" },
    });
  }
  if (!response.ok) {
    response = await send({ locales: localesFor(language) });
  }
  if (!response.ok) {
    const detail = (await response.text()).slice(0, 180);
    throw new Error(`SpeechHttp${response.status}:${detail}`);
  }
  const json = (await response.json()) as SpeechResponse;
  return (json.phrases ?? []).flatMap((phrase) => {
    const startMs = phrase.offsetMilliseconds ?? 0;
    const endMs = startMs + (phrase.durationMilliseconds ?? 0);
    const words = (phrase.words ?? []).map((word) => {
      const wordStart = word.offsetMilliseconds ?? startMs;
      return {
        text: word.text ?? "",
        startMs: wordStart,
        endMs: wordStart + (word.durationMilliseconds ?? 0),
      };
    });
    return splitAtPauses({ text: phrase.text ?? "", startMs, endMs, words });
  });
}

const PAUSE_MS = 1000;

/** The model may return minutes of speech as one phrase. Break it where the person paused. */
export function splitAtPauses(phrase: TranscriptPhrase): TranscriptPhrase[] {
  const groups: TranscriptWord[][] = [];
  for (const word of phrase.words) {
    const last = groups.at(-1);
    if (!last || word.startMs - last.at(-1)!.endMs >= PAUSE_MS) groups.push([word]);
    else last.push(word);
  }
  if (groups.length < 2) return [phrase];
  return groups.map((words) => ({
    text: words.map((word) => word.text.trim()).join(" "),
    startMs: words[0]!.startMs,
    endMs: words.at(-1)!.endMs,
    words,
  }));
}
