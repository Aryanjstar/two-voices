import { EgressClient } from "livekit-server-sdk";
import {
  AudioChannel,
  EncodedFileType,
  EncodingOptionsPreset,
  FileOutput,
  Output,
  StartEgressRequest,
} from "@livekit/protocol";
import { getEnv } from "@/server/env";

function livekitHttpUrl(url: string): string {
  return url.replace(/^ws/, "http");
}

export function egressClient(): EgressClient | null {
  const env = getEnv();
  if (!env.LIVEKIT_URL || !env.LIVEKIT_API_KEY || !env.LIVEKIT_API_SECRET) {
    return null;
  }
  return new EgressClient(
    livekitHttpUrl(env.LIVEKIT_URL),
    env.LIVEKIT_API_KEY,
    env.LIVEKIT_API_SECRET,
  );
}

function fileOutput(fileType: EncodedFileType, filepath: string): Output {
  return new Output({
    config: {
      case: "file",
      value: new FileOutput({ fileType, filepath }),
    },
  });
}

export async function startDualAudioEgress(input: {
  roomName: string;
  seatA: string;
  seatB: string;
  filepath: string;
}): Promise<string> {
  const client = egressClient();
  if (!client) throw new Error("LiveKit is not configured");
  const info = await client.startEgress(
    new StartEgressRequest({
      roomName: input.roomName,
      source: {
        case: "media",
        value: {
          audio: {
            routes: [
              {
                match: { case: "participantIdentity", value: input.seatA },
                channel: AudioChannel.LEFT,
              },
              {
                match: { case: "participantIdentity", value: input.seatB },
                channel: AudioChannel.RIGHT,
              },
            ],
          },
        },
      },
      outputs: [fileOutput(EncodedFileType.OGG, input.filepath)],
    }),
  );
  if (!info.egressId) throw new Error("Egress did not return an id");
  return info.egressId;
}

export async function startVideoEgress(input: {
  roomName: string;
  filepath: string;
}): Promise<string> {
  const client = egressClient();
  if (!client) throw new Error("LiveKit is not configured");
  const info = await client.startEgress(
    new StartEgressRequest({
      roomName: input.roomName,
      source: {
        case: "template",
        value: { layout: "grid" },
      },
      encoding: {
        case: "preset",
        value: EncodingOptionsPreset.H264_720P_30,
      },
      outputs: [fileOutput(EncodedFileType.MP4, input.filepath)],
    }),
  );
  if (!info.egressId) throw new Error("Egress did not return an id");
  return info.egressId;
}

export async function stopEgress(egressId: string): Promise<void> {
  const client = egressClient();
  if (!client) return;
  try {
    await client.stopEgress(egressId);
  } catch {
    // The recorder may already have finished.
  }
}
