"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { CallView } from "@/server/calls/service";
import type { ConsentNotice } from "@/server/calls/consent";
import {
  audioConstraints,
  bluetoothSuspected,
  browserFamily,
  joinStorageKey,
  osFamily,
  type CaptureMode,
} from "@/capture/devices";
import { NeutralFigure } from "@/ui/Seats";

type Props = {
  call: CallView;
  english: ConsentNotice;
  hindi: ConsentNotice;
};

export function LobbyClient({ call, english, hindi }: Props) {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [mics, setMics] = useState<MediaDeviceInfo[]>([]);
  const [cams, setCams] = useState<MediaDeviceInfo[]>([]);
  const [micId, setMicId] = useState("");
  const [camId, setCamId] = useState("");
  const [cameraOn, setCameraOn] = useState(true);
  const [cameraProblem, setCameraProblem] = useState(false);
  // Off unless they say so: without headphones the other person hears an echo.
  const [headphones, setHeadphones] = useState(false);
  const [locale, setLocale] = useState<"en" | "hi">("en");
  const [record, setRecord] = useState(false);
  const [training, setTraining] = useState(false);
  const [adult, setAdult] = useState(false);
  const [level, setLevel] = useState(0);
  const [heard, setHeard] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [partnerHere, setPartnerHere] = useState(false);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const notice = locale === "hi" ? hindi : english;
  const [otherName, setOtherName] = useState(
    call.seat === "a" ? call.partnerName : call.hostName,
  );
  const captureMode: CaptureMode = headphones ? "studio" : "standard";
  const selectedMic = mics.find((item) => item.deviceId === micId);
  const btWarning = selectedMic
    ? bluetoothSuspected(selectedMic.label)
    : false;

  // A quiet voice is a hint, never a lock: the call warns again if it hears nothing.
  const canJoin = !micError && adult && !busy;
  const joinHint = useMemo(() => {
    if (micError) return "Allow the microphone first.";
    if (!adult) return "Confirm you are 18 or older.";
    if (!heard) return "We haven't heard you yet. Say something to check your microphone.";
    if (record) return "Nothing records yet. Once you both agree, press Start recording in the call.";
    return "You can join without agreeing to recording.";
  }, [adult, heard, micError, record]);

  useEffect(() => {
    let cancelled = false;
    async function ping() {
      try {
        const response = await fetch(`/api/calls/${call.id}/presence`, {
          method: "POST",
        });
        if (!response.ok) return;
        const body = (await response.json()) as {
          partnerHere: boolean;
          partnerName: string | null;
        };
        if (cancelled) return;
        setPartnerHere(body.partnerHere);
        if (body.partnerName) setOtherName(body.partnerName);
      } catch {
        // Presence is advisory.
      }
    }
    void ping();
    const timer = window.setInterval(() => void ping(), 5000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [call.id]);

  useEffect(() => {
    let stopped = false;
    let audioContext: AudioContext | null = null;
    let raf = 0;

    async function start() {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      setMicError(null);
      try {
        const audio = audioConstraints(captureMode, micId || undefined);
        const stream = await navigator.mediaDevices
          .getUserMedia({
            audio,
            video: cameraOn
              ? { deviceId: camId ? { exact: camId } : undefined }
              : false,
          })
          .catch(async (error: unknown) => {
            if (!cameraOn) throw error;
            // A blocked or busy camera must not stop anyone from joining.
            const voiceOnly = await navigator.mediaDevices.getUserMedia({ audio });
            if (!stopped) {
              setCameraProblem(true);
              setCameraOn(false);
            }
            return voiceOnly;
          });
        if (stopped) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = cameraOn ? stream : null;
        }
        const devices = await navigator.mediaDevices.enumerateDevices();
        setMics(devices.filter((item) => item.kind === "audioinput"));
        setCams(devices.filter((item) => item.kind === "videoinput"));
        const audioTrack = stream.getAudioTracks()[0];
        if (audioTrack && !micId) setMicId(audioTrack.getSettings().deviceId ?? "");
        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack && !camId) setCamId(videoTrack.getSettings().deviceId ?? "");

        audioContext = new AudioContext();
        const source = audioContext.createMediaStreamSource(stream);
        const analyser = audioContext.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);
        const data = new Float32Array(analyser.fftSize);
        const tick = () => {
          analyser.getFloatTimeDomainData(data);
          let sum = 0;
          for (const value of data) sum += value * value;
          const rms = Math.sqrt(sum / data.length);
          // Show -55 to -10 dB as 0 to 100, so ordinary laptop speech moves the bar.
          const db = 20 * Math.log10(rms + 1e-9);
          const next = Math.round(Math.min(100, Math.max(0, ((db + 55) / 45) * 100)));
          setLevel(next);
          if (db > -45) setHeard(true);
          raf = window.requestAnimationFrame(tick);
        };
        tick();
      } catch {
        setMicError(
          "Your browser is blocking the microphone. Click the icon beside the address, allow the microphone, then try again.",
        );
      }
    }

    void start();
    return () => {
      stopped = true;
      window.cancelAnimationFrame(raf);
      streamRef.current?.getTracks().forEach((track) => track.stop());
      void audioContext?.close();
    };
  }, [call.id, camId, cameraOn, captureMode, micId]);

  async function join(recordingGranted: boolean) {
    setBusy(true);
    setFormError(null);
    try {
      const consentResponse = await fetch(`/api/calls/${call.id}/consents`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          noticeVersion: notice.version,
          noticeLocale: locale,
          adultConfirmed: adult,
          decisions: [
            {
              purpose: "recording",
              decision: recordingGranted ? "granted" : "declined",
            },
            {
              purpose: "ai_training",
              decision: training ? "granted" : "declined",
            },
          ],
        }),
      });
      if (!consentResponse.ok) {
        const body = (await consentResponse.json()) as {
          error?: { message?: string };
        };
        throw new Error(body.error?.message ?? "Could not save your choices.");
      }
      sessionStorage.setItem(
        joinStorageKey(call.id),
        JSON.stringify({
          captureMode,
          cameraOn,
          micId: micId || undefined,
          camId: camId || undefined,
          recordingGranted,
          clientInfo: {
            browser: browserFamily(navigator.userAgent),
            os: osFamily(navigator.userAgent),
            sampleRate: 48000,
            bluetoothSuspected: btWarning,
          },
        }),
      );
      streamRef.current?.getTracks().forEach((track) => track.stop());
      router.push(`/c/${call.id}/call`);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Could not join.");
      setBusy(false);
    }
  }

  return (
    <div className="lob">
      <section className="stack" aria-label="Camera and microphone">
        <div
          className={`seat ${call.seat === "b" ? "b" : ""}`}
          style={{ width: "100%", margin: 0, aspectRatio: "4/3" }}
        >
          {cameraOn && !micError ? (
            <video ref={videoRef} autoPlay muted playsInline />
          ) : (
            <NeutralFigure fill={call.seat === "b" ? "#0B7A83" : "#F5B400"} />
          )}
          <span className="tag">You</span>
        </div>
        {micError ? (
          <div className="note bad" role="alert">
            <span>
              <strong>Your browser is blocking the microphone</strong>
              Select the icon beside the web address, choose Allow for the
              microphone, then try again.
            </span>
          </div>
        ) : (
          <div className="stack" style={{ gap: "var(--s2)" }}>
            <div className="row between">
              <strong>Say something</strong>
              <span className={heard ? "ok sm" : "sm"} style={{ fontWeight: 600 }}>
                {heard ? "We can hear you" : "Waiting for your voice"}
              </span>
            </div>
            <div
              className={`bar ${call.seat === "b" ? "b" : ""}`}
              role="meter"
              aria-label="Microphone level"
              aria-valuenow={level}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <i style={{ ["--w" as string]: `${level}%` }} />
            </div>
          </div>
        )}
        <div className="dv">
          <label className="field">
            Microphone
            <select
              value={micId}
              onChange={(event) => setMicId(event.target.value)}
            >
              {mics.map((item) => (
                <option key={item.deviceId} value={item.deviceId}>
                  {item.label || "Microphone"}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Camera
            <select
              value={camId}
              onChange={(event) => setCamId(event.target.value)}
            >
              {cams.map((item) => (
                <option key={item.deviceId} value={item.deviceId}>
                  {item.label || "Camera"}
                </option>
              ))}
            </select>
          </label>
        </div>
        {btWarning ? (
          <p className="sm">
            This looks like a Bluetooth microphone, which often lowers audio
            quality. Wired headphones are better.
          </p>
        ) : null}
        <label className="tick">
          <input
            type="checkbox"
            checked={cameraOn}
            onChange={(event) => {
              setCameraProblem(false);
              setCameraOn(event.target.checked);
            }}
          />
          <span>
            Join with my camera on
            <small>
              {cameraProblem
                ? "We couldn't use your camera. It may be blocked or open in another app. You can still join by voice."
                : "You can change this during the call."}
            </small>
          </span>
        </label>
      </section>
      <form
        className="stack lg"
        aria-label="Join the call"
        onSubmit={(event) => {
          event.preventDefault();
          if (canJoin) void join(record);
        }}
      >
        <p className={partnerHere ? "partner here" : "partner"} role="status">
          <i></i>
          {partnerHere && otherName
            ? `${otherName} is here and waiting for you`
            : otherName
              ? `${otherName} is not here yet. You can go in and wait.`
              : "Nobody has joined yet. You can go in and wait."}
        </p>
        <fieldset>
          <legend>Are you wearing headphones?</legend>
          <div className="opts">
            <label>
              <input
                type="radio"
                name="headphones"
                checked={headphones}
                onChange={() => setHeadphones(true)}
              />
              Yes
            </label>
            <label>
              <input
                type="radio"
                name="headphones"
                checked={!headphones}
                onChange={() => setHeadphones(false)}
              />
              No
            </label>
          </div>
          <p className="sm soft" style={{ marginTop: "var(--s2)" }}>
            Choose Yes only if they are on now. It gives the purest sound, but on
            speakers the other person hears an echo.
          </p>
        </fieldset>
        <fieldset className="consent">
          <legend>{notice.title}</legend>
          <p className="sm" lang={locale}>
            {notice.paragraphs.join(" ")}{" "}
            <button
              className="link"
              type="button"
              lang={locale === "hi" ? "en" : "hi"}
              onClick={() => setLocale(locale === "hi" ? "en" : "hi")}
            >
              {notice.hindiLink}
            </button>
          </p>
          <label className="tick">
            <input
              type="checkbox"
              checked={record}
              onChange={(event) => setRecord(event.target.checked)}
            />
            <span>{notice.record}</span>
          </label>
          <label className="tick">
            <input
              type="checkbox"
              checked={training}
              onChange={(event) => setTraining(event.target.checked)}
            />
            <span>
              {notice.training}
              <small>{notice.trainingHint}</small>
            </span>
          </label>
          <label className="tick">
            <input
              type="checkbox"
              checked={adult}
              onChange={(event) => setAdult(event.target.checked)}
            />
            <span>{notice.adult}</span>
          </label>
        </fieldset>
        {formError ? <p className="err">{formError}</p> : null}
        <div className="stack" style={{ gap: "var(--s2)" }}>
          <button className="btn primary wide" type="submit" disabled={!canJoin}>
            Join the call
          </button>
          <p className="sm soft">{joinHint}</p>
        </div>
      </form>
    </div>
  );
}
