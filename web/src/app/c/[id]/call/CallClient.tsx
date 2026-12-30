"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AudioPresets,
  DisconnectReason,
  Room,
  RoomEvent,
  Track,
  type RemoteTrack,
} from "livekit-client";
import type { CallView } from "@/server/calls/service";
import {
  audioConstraints,
  joinStorageKey,
  type JoinChoices,
} from "@/capture/devices";
import { TakeRecorder } from "@/capture/recorder";
import { closeTake, openTake, uploadPending } from "@/capture/uploader";
import { NeutralFigure } from "@/ui/Seats";

// The finished files come from the server recording. The on-device copy is not
// merged into them yet, so uploading it would only slow the call down.
const DEVICE_COPY: boolean = false;

type StoredJoin = JoinChoices & {
  clientInfo?: {
    browser: string;
    os: string;
    sampleRate: number;
    bluetoothSuspected: boolean;
  };
};

export function CallClient({ call }: { call: CallView }) {
  const router = useRouter();
  const localVideo = useRef<HTMLVideoElement>(null);
  const remoteVideo = useRef<HTMLVideoElement>(null);
  const remoteAudio = useRef<HTMLAudioElement>(null);
  const roomRef = useRef<Room | null>(null);
  const recorderRef = useRef<TakeRecorder | null>(null);
  const takeIdRef = useRef<string | null>(null);
  const finishedRef = useRef(false);
  const mounts = useRef(0);
  const [status, setStatus] = useState("Connecting");
  const [muted, setMuted] = useState(false);
  const [cameraOn, setCameraOn] = useState(true);
  const [partnerHere, setPartnerHere] = useState(false);
  const [partnerVideo, setPartnerVideo] = useState(false);
  const [replaced, setReplaced] = useState(false);
  const [ending, setEnding] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [recordingStatus, setRecordingStatus] = useState(call.recordingStatus);
  const [silent, setSilent] = useState(false);
  const [saving, setSaving] = useState(false);
  const started = useRef(0);

  const [agreed, setAgreed] = useState<{ me: boolean; other: boolean } | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [otherName, setOtherName] = useState(
    call.seat === "a" ? call.partnerName : call.hostName,
  );
  const host = call.seat === "a";

  const finishCapture = useCallback(async () => {
    const recorder = recorderRef.current;
    const takeId = takeIdRef.current;
    if (!recorder || !takeId || finishedRef.current) return;
    finishedRef.current = true;
    setSaving(true);
    const result = await recorder.stop();
    recorderRef.current = null;
    await uploadPending(call.userId, takeId, false);
    await closeTake(takeId, result.chunkCount, result.frameCount);
  }, [call.userId]);

  useEffect(() => {
    started.current = Date.now();
    const timer = window.setInterval(() => {
      setElapsed(Math.floor((Date.now() - started.current) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function poll() {
      const response = await fetch(`/api/calls/${call.id}/progress`);
      if (!response.ok) return;
      const body = (await response.json()) as {
        status: string;
        recordingStatus: string;
        agreed: { me: boolean; other: boolean } | null;
      };
      if (cancelled) return;
      setRecordingStatus(body.recordingStatus);
      setAgreed(body.agreed);
      if (body.status === "ended") {
        await finishCapture();
        router.push(`/c/${call.id}`);
      }
    }
    void poll();
    const timer = window.setInterval(() => void poll(), 2000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [call.id, router, finishCapture]);

  useEffect(() => {
    mounts.current += 1;
    const room =
      roomRef.current ??
      new Room({
        audioCaptureDefaults: audioConstraints("standard"),
        publishDefaults: {
          dtx: false,
          audioPreset: AudioPresets.speech,
        },
      });
    roomRef.current = room;

    function attachLocal() {
      const cam = room.localParticipant.getTrackPublication(Track.Source.Camera);
      if (cam?.track && localVideo.current) {
        cam.track.attach(localVideo.current);
      }
    }

    function showPeople() {
      const [other] = room.remoteParticipants.values();
      setPartnerHere(Boolean(other));
      if (other?.name) setOtherName(other.name);
      const cam = other?.getTrackPublication(Track.Source.Camera);
      setPartnerVideo(Boolean(cam?.track && !cam.isMuted));
    }

    function attachRemote(track: RemoteTrack) {
      if (track.kind === Track.Kind.Video && remoteVideo.current) {
        track.attach(remoteVideo.current);
      }
      if (track.kind === Track.Kind.Audio && remoteAudio.current) {
        track.attach(remoteAudio.current);
      }
      showPeople();
    }

    room
      .on(RoomEvent.TrackSubscribed, (track) => attachRemote(track))
      .on(RoomEvent.TrackUnsubscribed, (track) => {
        track.detach();
        showPeople();
      })
      .on(RoomEvent.TrackMuted, showPeople)
      .on(RoomEvent.TrackUnmuted, showPeople)
      .on(RoomEvent.LocalTrackPublished, () => attachLocal())
      .on(RoomEvent.ParticipantConnected, showPeople)
      .on(RoomEvent.ParticipantDisconnected, showPeople)
      .on(RoomEvent.LocalAudioSilenceDetected, () => setSilent(true))
      .on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
        if (speakers.some((person) => person.isLocal)) setSilent(false);
      })
      .on(RoomEvent.Reconnecting, () => setStatus("Reconnecting"))
      .on(RoomEvent.Reconnected, () => setStatus("In the call"))
      .on(RoomEvent.Disconnected, (reason) => {
        if (mounts.current === 0) return;
        if (reason === DisconnectReason.DUPLICATE_IDENTITY) {
          setReplaced(true);
          setStatus("You opened this call in another tab.");
          return;
        }
        router.push(`/c/${call.id}/lobby`);
      });

    async function connect() {
      if (room.state !== "disconnected") {
        attachLocal();
        if (room.state === "connected") setStatus("In the call");
        return;
      }
      const raw = sessionStorage.getItem(joinStorageKey(call.id));
      const choices: StoredJoin = raw
        ? (JSON.parse(raw) as StoredJoin)
        : {
            captureMode: "standard",
            cameraOn: true,
            recordingGranted: false,
          };
      setCameraOn(choices.cameraOn);
      const tokenResponse = await fetch(`/api/calls/${call.id}/token`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          captureMode: choices.captureMode,
          clientInfo: choices.clientInfo,
        }),
      });
      if (!tokenResponse.ok) {
        setStatus("Could not join the call.");
        return;
      }
      const token = (await tokenResponse.json()) as {
        serverUrl: string;
        token: string;
      };
      await room.connect(token.serverUrl, token.token);
      if (mounts.current === 0) return;
      await room.localParticipant.setMicrophoneEnabled(
        true,
        audioConstraints(choices.captureMode, choices.micId),
      );
      if (choices.cameraOn) {
        try {
          await room.localParticipant.setCameraEnabled(true, {
            deviceId: choices.camId,
          });
        } catch {
          setCameraOn(false);
        }
      }
      attachLocal();
      room.remoteParticipants.forEach((participant) => {
        participant.trackPublications.forEach((publication) => {
          if (publication.track) attachRemote(publication.track);
        });
      });
      showPeople();
      setStatus("In the call");

      if (DEVICE_COPY && choices.recordingGranted) {
        const mic = room.localParticipant.getTrackPublication(
          Track.Source.Microphone,
        )?.track?.mediaStreamTrack;
        if (mic) {
          try {
            const opened = await openTake(call.id);
            takeIdRef.current = opened.takeId;
            const recorder = new TakeRecorder();
            recorder.onSilent = setSilent;
            recorder.onPiece = () => {
              if (takeIdRef.current) {
                void uploadPending(call.userId, takeIdRef.current, false);
              }
            };
            await recorder.start(mic, opened.takeId, call.userId);
            recorderRef.current = recorder;
          } catch {
            setStatus("In the call. Device recording could not start; the server copy will be used.");
          }
        }
      }
    }

    void connect().catch((error: unknown) => {
      if (mounts.current > 0) {
        setStatus(
          error instanceof Error ? error.message : "Could not join the call.",
        );
      }
    });
    return () => {
      mounts.current -= 1;
      window.setTimeout(() => {
        if (mounts.current === 0) {
          void room.disconnect();
          if (roomRef.current === room) roomRef.current = null;
        }
      }, 100);
    };
  }, [call.id, call.userId, router]);

  async function toggleMute() {
    const room = roomRef.current;
    if (!room) return;
    const next = !muted;
    await room.localParticipant.setMicrophoneEnabled(!next);
    recorderRef.current?.setMuted(next);
    setMuted(next);
  }

  async function toggleCamera() {
    const room = roomRef.current;
    if (!room) return;
    const next = !cameraOn;
    await room.localParticipant.setCameraEnabled(next);
    setCameraOn(next);
    const cam = room.localParticipant.getTrackPublication(Track.Source.Camera);
    if (next && cam?.track && localVideo.current) {
      cam.track.attach(localVideo.current);
    }
  }

  async function startRecording() {
    setStartError(null);
    setRecordingStatus("starting");
    try {
      const response = await fetch(`/api/calls/${call.id}/recording`, {
        method: "POST",
      });
      const body = (await response.json()) as {
        recordingStatus?: string;
        error?: { message?: string };
      };
      if (!response.ok || !body.recordingStatus) {
        throw new Error(body.error?.message);
      }
      setRecordingStatus(body.recordingStatus);
    } catch (error) {
      setRecordingStatus("none");
      setStartError(
        (error instanceof Error && error.message) ||
          "Recording did not start. Try again.",
      );
    }
  }

  async function leave() {
    await finishCapture();
    await roomRef.current?.disconnect();
    router.push(`/c/${call.id}`);
  }

  async function endForBoth() {
    setEnding(true);
    await finishCapture();
    await fetch(`/api/calls/${call.id}/end`, { method: "POST" });
    await roomRef.current?.disconnect();
    router.push(`/c/${call.id}`);
  }

  const name = otherName ?? "the other person";
  const canRecord = Boolean(partnerHere && agreed?.me && agreed.other);
  const recordHint = !agreed
    ? null
    : !agreed.me
      ? "You haven't agreed to recording. To change that, press Leave and join again."
      : !partnerHere
        ? `You can record once ${name} is here.`
        : !agreed.other
          ? `${name} hasn't agreed to recording. They can press Leave and join again to change that.`
          : "You both agreed. Press Start recording when you are ready.";

  const minutes = String(Math.floor(elapsed / 60)).padStart(2, "0");
  const seconds = String(elapsed % 60).padStart(2, "0");

  return (
    <div className="stage">
      <header className="chead">
        <div>
          <strong>{call.title}</strong>
          <small>{call.topic ? `Topic: ${call.topic}` : status}</small>
        </div>
        <span
          className={`badge ${recordingStatus === "recording" ? "live" : ""}`}
          role="status"
        >
          {recordingStatus === "recording" ? (
            <>
              <i></i>Recording
            </>
          ) : recordingStatus === "starting" ? (
            "Starting"
          ) : (
            "Not recording"
          )}
        </span>
        <span>
          {minutes}:{seconds}
        </span>
      </header>
      <main className="videos">
        <div
          className="v"
          style={{
            ["--c" as string]: call.seat === "a" ? "var(--a)" : "var(--b)",
            ["--ci" as string]: "var(--ink)",
          }}
        >
          <video
            ref={localVideo}
            autoPlay
            muted
            playsInline
            style={{ display: cameraOn ? "block" : "none" }}
          />
          {cameraOn ? null : (
            <NeutralFigure fill={call.seat === "a" ? "#F5B400" : "#0B7A83"} />
          )}
          <span className="tag">You</span>
        </div>
        <div
          className="v"
          style={{
            ["--c" as string]: call.seat === "a" ? "var(--b)" : "var(--a)",
            ["--ci" as string]: "var(--stage)",
          }}
        >
          <video
            ref={remoteVideo}
            autoPlay
            playsInline
            style={{ display: partnerHere && partnerVideo ? "block" : "none" }}
          />
          {partnerHere && !partnerVideo ? (
            <NeutralFigure fill={call.seat === "a" ? "#0B7A83" : "#F5B400"} />
          ) : null}
          {partnerHere ? null : (
            <div className="msg">
              <h2>Waiting for {name}</h2>
              <p>
                {host
                  ? "Stay on this page. They can join any time from your link."
                  : "Stay on this page. The call starts when they join."}
              </p>
            </div>
          )}
          <span className="tag">{otherName ?? "Partner"}</span>
        </div>
      </main>
      <audio ref={remoteAudio} autoPlay />
      {replaced ? (
        <p className="note" role="alert">
          You opened this call in another tab.
        </p>
      ) : null}
      {status === "Reconnecting" ? (
        <p className="note" role="status">
          Reconnecting.
        </p>
      ) : null}
      {silent && !muted ? (
        <p className="note warn" role="status">
          We cannot hear you. Check that the microphone is not muted in the
          system settings.
        </p>
      ) : null}
      {saving ? (
        <p className="note" role="status">
          Saving your voice. Keep this tab open.
        </p>
      ) : null}
      {recordingStatus === "none" && (startError ?? recordHint) ? (
        <p className="rechint" role="status">
          {startError ?? recordHint}
        </p>
      ) : null}
      <nav className="ctl" aria-label="Call controls">
        {recordingStatus === "none" ? (
          <button
            className="rec"
            type="button"
            disabled={!canRecord}
            onClick={() => void startRecording()}
          >
            Start recording
          </button>
        ) : null}
        <button type="button" className={muted ? "off" : ""} onClick={() => void toggleMute()}>
          {muted ? "Unmute" : "Mute"}
        </button>
        <button
          type="button"
          className={cameraOn ? "" : "off"}
          onClick={() => void toggleCamera()}
        >
          {cameraOn ? "Stop video" : "Start video"}
        </button>
        <button type="button" onClick={() => void leave()}>
          Leave
        </button>
        {host ? (
          <button
            className="end"
            type="button"
            disabled={ending}
            onClick={() => setConfirmEnd(true)}
          >
            End for both
          </button>
        ) : null}
      </nav>
      {confirmEnd ? (
        <div className="scrim">
          <section className="dialog" role="dialog" aria-modal="true" aria-labelledby="end-title">
            <h2 id="end-title">End the call for both of you?</h2>
            <p>
              {recordingStatus === "none"
                ? "Nothing has been recorded, so there will be no files."
                : "Recording stops and we start preparing your files."}{" "}
              You cannot restart this conversation.
            </p>
            <div className="row acts">
              <button className="btn danger" type="button" onClick={() => void endForBoth()}>
                End for both
              </button>
              <button className="btn" type="button" onClick={() => setConfirmEnd(false)}>
                Keep talking
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
