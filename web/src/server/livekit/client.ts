import {
  AccessToken,
  RoomServiceClient,
  WebhookReceiver,
  type WebhookEvent,
} from "livekit-server-sdk";
import { getEnv } from "@/server/env";

export const ROOM_TOKEN_TTL_SECONDS = 300;
export const ROOM_TOKEN_TTL_MS = ROOM_TOKEN_TTL_SECONDS * 1000;

function livekitConfig(): {
  url: string;
  apiKey: string;
  apiSecret: string;
} | null {
  const env = getEnv();
  if (!env.LIVEKIT_URL || !env.LIVEKIT_API_KEY || !env.LIVEKIT_API_SECRET) {
    return null;
  }
  return {
    url: env.LIVEKIT_URL,
    apiKey: env.LIVEKIT_API_KEY,
    apiSecret: env.LIVEKIT_API_SECRET,
  };
}

export function livekitConfigured(): boolean {
  return livekitConfig() !== null;
}

export function livekitServerUrl(): string {
  const config = livekitConfig();
  if (!config) {
    throw new Error("LiveKit is not configured");
  }
  return config.url;
}

function livekitHttpUrl(url: string): string {
  return url.replace(/^ws/, "http");
}

export async function mintRoomToken(input: {
  identity: string;
  roomName: string;
  name?: string;
}): Promise<string> {
  const config = livekitConfig();
  if (!config) {
    throw new Error("LiveKit is not configured");
  }
  const token = new AccessToken(config.apiKey, config.apiSecret, {
    identity: input.identity,
    name: input.name,
    ttl: ROOM_TOKEN_TTL_SECONDS,
  });
  token.addGrant({
    roomJoin: true,
    room: input.roomName,
    canPublish: true,
    canSubscribe: true,
    canPublishData: false,
  });
  return token.toJwt();
}

/** Who is connected right now, asked of the call server itself. */
export async function connectedIdentities(roomName: string): Promise<string[]> {
  const config = livekitConfig();
  if (!config) return [];
  const client = new RoomServiceClient(
    livekitHttpUrl(config.url),
    config.apiKey,
    config.apiSecret,
  );
  try {
    const people = await client.listParticipants(roomName);
    return people.map((person) => person.identity);
  } catch {
    return [];
  }
}

export async function deleteRoom(roomName: string): Promise<void> {
  const config = livekitConfig();
  if (!config) return;
  const client = new RoomServiceClient(
    livekitHttpUrl(config.url),
    config.apiKey,
    config.apiSecret,
  );
  try {
    await client.deleteRoom(roomName);
  } catch {
    // The room may already be gone.
  }
}

export async function receiveWebhook(
  rawBody: string,
  authHeader: string | null,
): Promise<WebhookEvent> {
  const config = livekitConfig();
  if (!config) {
    throw new Error("LiveKit is not configured");
  }
  const receiver = new WebhookReceiver(config.apiKey, config.apiSecret);
  return receiver.receive(rawBody, authHeader ?? undefined);
}
