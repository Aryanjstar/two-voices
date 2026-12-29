import { encodePiece, PIECE_FRAMES, SAMPLE_RATE } from "./pcm";
import { writePiece } from "./store";

export type TakeResult = { chunkCount: number; frameCount: number };

export class TakeRecorder {
  private context: AudioContext | null = null;
  private worklet: AudioWorkletNode | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private pending = new Float32Array(PIECE_FRAMES);
  private pendingCount = 0;
  private seq = 0;
  private frames = 0;
  private muted = false;
  private silentMs = 0;
  private userId = "";
  private takeId = "";
  onSilent: ((silent: boolean) => void) | null = null;
  onPiece: ((seq: number) => void) | null = null;

  async start(track: MediaStreamTrack, takeId: string, userId: string): Promise<void> {
    this.takeId = takeId;
    this.userId = userId;
    this.context = new AudioContext({ sampleRate: SAMPLE_RATE });
    if (this.context.sampleRate !== SAMPLE_RATE) {
      await this.context.close();
      this.context = null;
      throw new Error("This browser did not give 48 kHz audio.");
    }
    await this.context.audioWorklet.addModule("/capture-worklet.js");
    const stream = new MediaStream([track]);
    this.source = this.context.createMediaStreamSource(stream);
    this.worklet = new AudioWorkletNode(this.context, "capture-processor");
    this.worklet.port.onmessage = (event: MessageEvent) => {
      const data = event.data as {
        type: string;
        samples: Float32Array;
        missed?: boolean;
      };
      if (data.type !== "block") return;
      this.push(data.samples, Boolean(data.missed));
    };
    this.source.connect(this.worklet);
    this.worklet.connect(this.context.destination);
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.worklet?.port.postMessage({ type: "mute", muted });
    if (muted) {
      this.silentMs = 0;
      this.onSilent?.(false);
    }
  }

  async stop(): Promise<TakeResult> {
    this.worklet?.disconnect();
    this.source?.disconnect();
    if (this.pendingCount > 0) {
      await this.flush(this.pendingCount);
    }
    await this.context?.close();
    this.context = null;
    return { chunkCount: this.seq, frameCount: this.frames };
  }

  private push(samples: Float32Array, missed: boolean): void {
    let offset = 0;
    while (offset < samples.length) {
      const room = PIECE_FRAMES - this.pendingCount;
      const take = Math.min(room, samples.length - offset);
      for (let i = 0; i < take; i += 1) {
        this.pending[this.pendingCount + i] = missed ? 0 : (samples[offset + i] ?? 0);
      }
      this.pendingCount += take;
      offset += take;
      this.frames += take;
      if (!this.muted) {
        let energy = 0;
        for (let i = 0; i < take; i += 1) {
          const value = samples[offset - take + i] ?? 0;
          energy += value * value;
        }
        const rms = Math.sqrt(energy / Math.max(1, take));
        if (rms < 0.0008) this.silentMs += (take / SAMPLE_RATE) * 1000;
        else this.silentMs = 0;
        this.onSilent?.(this.silentMs >= 15_000);
      }
      if (this.pendingCount === PIECE_FRAMES) {
        void this.flush(PIECE_FRAMES);
      }
    }
  }

  private async flush(count: number): Promise<void> {
    const slice = this.pending.slice(0, count);
    this.pendingCount = 0;
    const bytes = encodePiece(slice);
    const seq = this.seq;
    this.seq += 1;
    await writePiece(this.userId, this.takeId, seq, bytes);
    this.onPiece?.(seq);
  }
}
