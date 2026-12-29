export type CaptureMode = "studio" | "standard";

export type JoinChoices = {
  captureMode: CaptureMode;
  cameraOn: boolean;
  micId?: string;
  camId?: string;
  recordingGranted: boolean;
};

export function joinStorageKey(callId: string): string {
  return `two-voices-join-${callId}`;
}

export function audioConstraints(
  mode: CaptureMode,
  deviceId?: string,
): MediaTrackConstraints {
  const studio = mode === "studio";
  return {
    deviceId: deviceId ? { exact: deviceId } : undefined,
    echoCancellation: !studio,
    noiseSuppression: !studio,
    autoGainControl: !studio,
    channelCount: 1,
    sampleRate: 48000,
  };
}

export function browserFamily(ua: string): string {
  if (/Edg\//.test(ua)) return "edge";
  if (/Chrome\//.test(ua)) return "chrome";
  if (/Safari\//.test(ua) && !/Chrome\//.test(ua)) return "safari";
  if (/Firefox\//.test(ua)) return "firefox";
  return "other";
}

export function osFamily(ua: string): string {
  if (/iPhone|iPad|iPod/.test(ua)) return "ios";
  if (/Android/.test(ua)) return "android";
  if (/Mac OS X/.test(ua)) return "macos";
  if (/Windows/.test(ua)) return "windows";
  return "other";
}

export function bluetoothSuspected(label: string): boolean {
  return /airpods|bluetooth|hands-free|headset/i.test(label);
}
