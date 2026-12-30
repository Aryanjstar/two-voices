"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { CallView } from "@/server/calls/service";
import { resumeUploads } from "@/capture/uploader";

type Turn = {
  idx: number;
  startMs: number;
  text: string;
  displayName: string;
  seat: string;
  overlaps: boolean;
};

type FileLink = {
  id: string;
  kind: string;
  url: string;
  participantId?: string | null;
};

type Quality = {
  participantId: string;
  displayName: string;
  grade: string;
  reasons: string[];
};

export function ResultClient({ call }: { call: CallView }) {
  const router = useRouter();
  const audioRef = useRef<HTMLAudioElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState(call.recordingStatus);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [files, setFiles] = useState<FileLink[]>([]);
  const [quality, setQuality] = useState<Quality[]>([]);
  const [showVideo, setShowVideo] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [includeAudio, setIncludeAudio] = useState(true);
  const [includeTranscript, setIncludeTranscript] = useState(true);
  const [includeVideo, setIncludeVideo] = useState(false);
  const [allowDownload, setAllowDownload] = useState(false);
  const [days, setDays] = useState(7);
  const [shares, setShares] = useState<{ id: string; expiresAt: string }[]>([]);

  const stereo = files.find((file) => file.kind === "stereo");
  const video = files.find((file) => file.kind === "video");
  const tracks = files.filter((file) => file.kind === "track");
  const pack = files.find((file) => file.kind === "pack");
  const transcriptTxt = files.find((file) => file.kind === "transcript_txt");
  const transcriptSrt = files.find((file) => file.kind === "transcript_srt");
  const transcriptJson = files.find((file) => file.kind === "transcript_json");
  const otherName = call.seat === "a" ? call.partnerName : call.hostName;

  useEffect(() => {
    void resumeUploads(call.userId);
  }, [call.userId]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const progress = await fetch(`/api/calls/${call.id}/progress`);
      let nextStatus = status;
      if (progress.ok) {
        const body = (await progress.json()) as { recordingStatus: string };
        nextStatus = body.recordingStatus;
        if (!cancelled) setStatus(body.recordingStatus);
      }
      if (nextStatus === "ready" || nextStatus === "partial") {
        const [transcript, fileRes, qualityRes, shareRes] = await Promise.all([
          fetch(`/api/calls/${call.id}/transcript`),
          fetch(`/api/calls/${call.id}/files`),
          fetch(`/api/calls/${call.id}/quality`),
          fetch(`/api/calls/${call.id}/shares`),
        ]);
        if (transcript.ok) {
          const body = (await transcript.json()) as { turns: Turn[] };
          if (!cancelled) setTurns(body.turns ?? []);
        }
        if (fileRes.ok) {
          const body = (await fileRes.json()) as { files: FileLink[] };
          if (!cancelled) setFiles(body.files ?? []);
        }
        if (qualityRes.ok) {
          const body = (await qualityRes.json()) as { reports: Quality[] };
          if (!cancelled) setQuality(body.reports ?? []);
        }
        if (shareRes.ok) {
          const body = (await shareRes.json()) as {
            shares: { id: string; expiresAt: string }[];
          };
          if (!cancelled) setShares(body.shares ?? []);
        }
      }
    }
    void load();
    const timer = window.setInterval(() => {
      if (!["ready", "partial", "failed", "none"].includes(status)) {
        void load();
      }
    }, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [call.id, status]);

  const heading = useMemo(() => {
    if (status === "ready") return "Your conversation is ready";
    if (status === "partial") return "Audio is ready. The transcript did not finish.";
    if (status === "failed") return "The recording could not be prepared";
    if (status === "none") return "Nothing was recorded";
    if (status === "uploading") return "Saving your voice";
    return "Preparing your files";
  }, [status]);

  function seek(ms: number) {
    if (!audioRef.current) return;
    audioRef.current.currentTime = ms / 1000;
    void audioRef.current.play();
  }

  const purge = call.purgeAfter
    ? new Date(call.purgeAfter).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : null;

  return (
    <div className="stack lg">
      <div>
        <h1>{call.title}</h1>
        <p className="lead">{heading}</p>
        {purge ? <p className="soft">Deleted on {purge}.</p> : null}
        <div className="row">
          {call.seat === "a" ? (
            <button className="btn" type="button" onClick={() => setShareOpen(true)}>
              Share
            </button>
          ) : null}
          {call.seat === "a" ? (
            <button className="btn" type="button" onClick={() => setDeleteOpen(true)}>
              Delete conversation
            </button>
          ) : null}
          <button className="btn" type="button" onClick={() => setWithdrawOpen(true)}>
            Change my choices
          </button>
        </div>
        {shareUrl ? <p className="soft">{shareUrl}</p> : null}
        {status === "none" ? (
          <p className="soft">
            Nobody pressed Start recording, so there are no files. Make a new
            conversation to try again.
          </p>
        ) : status !== "ready" && status !== "partial" && status !== "failed" ? (
          <p className="soft">You can close this tab. The files will appear here.</p>
        ) : null}
      </div>
      {stereo ? (
        <div className="res">
          <div className="stack lg">
            <section className="player" aria-label="Player">
              <audio ref={audioRef} src={stereo.url} controls />
              {showVideo && video ? (
                <video ref={videoRef} src={video.url} controls />
              ) : null}
              <div className="row">
                {video ? (
                  <button
                    className="btn"
                    type="button"
                    onClick={() => setShowVideo((value) => !value)}
                  >
                    {showVideo ? "Hide video" : "Show video"}
                  </button>
                ) : null}
              </div>
            </section>
            <div className="stack">
              <h2>Transcript</h2>
              {turns.length === 0 ? (
                <p className="soft">
                  {status === "ready"
                    ? "No speech was recognised in this recording."
                    : "No transcript yet."}
                </p>
              ) : (
                <ol className="turns">
                  {turns.map((turn) => (
                    <li key={turn.idx} className={turn.seat === "b" ? "b" : ""}>
                      <button type="button" onClick={() => seek(turn.startMs)}>
                        <time>
                          {turn.displayName}, {Math.floor(turn.startMs / 60000)}:{String(Math.floor(turn.startMs / 1000) % 60).padStart(2, "0")}
                          {turn.overlaps ? ", talking over the other person" : ""}
                        </time>
                        {turn.text}
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
          <aside>
            <section>
              <h2 style={{ marginBottom: "var(--s3)" }}>Downloads</h2>
              {pack ? (
                <p>
                  <a className="btn primary wide" href={pack.url} download>
                    Download everything
                  </a>
                </p>
              ) : null}
              <ul className="dl">
                {tracks.map((file) => (
                  <li key={file.id}>
                    <a href={file.url} download>
                      {file.url.includes("speaker_a") ? call.hostName : (call.partnerName ?? "Partner")}&apos;s voice (WAV)
                    </a>
                  </li>
                ))}
                <li>
                  <a href={stereo.url} download>
                    Both voices together (WAV)
                  </a>
                </li>
                {video ? (
                  <li>
                    <a href={video.url} download>
                      Video (MP4)
                    </a>
                  </li>
                ) : null}
                {transcriptTxt ? (
                  <li>
                    <a href={transcriptTxt.url} download>
                      Transcript TXT
                    </a>
                  </li>
                ) : null}
                {transcriptSrt ? (
                  <li>
                    <a href={transcriptSrt.url} download>
                      Transcript SRT
                    </a>
                  </li>
                ) : null}
                {transcriptJson ? (
                  <li>
                    <a href={transcriptJson.url} download>
                      Transcript JSON
                    </a>
                  </li>
                ) : null}
              </ul>
            </section>
            <section>
              <h2>Sound quality</h2>
              {quality.length === 0 ? (
                <p className="soft">Quality grades appear after processing.</p>
              ) : (
                quality.map((report) => (
                  <div className="g" key={report.participantId}>
                    <strong>
                      {report.grade === "ready"
                        ? "Ready"
                        : report.grade === "usable"
                          ? "Usable"
                          : "Re-record"}
                      , {report.displayName}
                    </strong>
                    <span className="sm soft" style={{ display: "block" }}>{report.reasons.join(" ")}</span>
                  </div>
                ))
              )}
            </section>
          </aside>
        </div>
      ) : null}
      {status === "failed" || status === "partial" ? (
        <button
          className="btn"
          type="button"
          onClick={() =>
            void fetch(`/api/calls/${call.id}/retry`, { method: "POST" }).then(
              () => setStatus("processing"),
            )
          }
        >
          Try again
        </button>
      ) : null}

      {shareOpen ? (
        <div className="scrim">
          <section className="dialog" role="dialog" aria-modal="true" aria-labelledby="share-title">
            <h2 id="share-title">Share this conversation</h2>
            <p>
              Anyone with the link can open it, without signing in.
              {otherName ? ` ${otherName} can see that it exists.` : ""}
            </p>
            <label className="tick">
              <input type="checkbox" checked={includeAudio} onChange={(e) => setIncludeAudio(e.target.checked)} />
              <span>Audio</span>
            </label>
            <label className="tick">
              <input type="checkbox" checked={includeTranscript} onChange={(e) => setIncludeTranscript(e.target.checked)} />
              <span>Transcript</span>
            </label>
            <label className="tick">
              <input type="checkbox" checked={includeVideo} onChange={(e) => setIncludeVideo(e.target.checked)} />
              <span>Video</span>
            </label>
            <label className="tick">
              <input type="checkbox" checked={allowDownload} onChange={(e) => setAllowDownload(e.target.checked)} />
              <span>
                Let them download files
                <small>Downloaded copies cannot be called back.</small>
              </span>
            </label>
            <label className="field">
              Link stops working after
              <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
                <option value={1}>1 day</option>
                <option value={7}>7 days</option>
                <option value={30}>30 days</option>
              </select>
            </label>
            {shares.map((share) => (
              <div className="row between" key={share.id}>
                <span className="soft sm">Active until {new Date(share.expiresAt).toLocaleDateString("en-GB")}</span>
                <button
                  className="btn"
                  type="button"
                  onClick={() =>
                    void fetch(`/api/shares/${share.id}`, { method: "DELETE" }).then(() =>
                      setShares((current) => current.filter((item) => item.id !== share.id)),
                    )
                  }
                >
                  Revoke
                </button>
              </div>
            ))}
            <div className="row acts">
              <button
                className="btn primary"
                type="button"
                onClick={() =>
                  void fetch(`/api/calls/${call.id}/shares`, {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({
                      includeAudio,
                      includeTranscript,
                      includeVideo,
                      allowDownload,
                      days,
                    }),
                  })
                    .then((response) => response.json())
                    .then((body: { share?: { url: string } }) => {
                      if (body.share?.url) {
                        setShareUrl(body.share.url);
                        setShareOpen(false);
                      }
                    })
                }
              >
                Create link
              </button>
              <button className="btn" type="button" onClick={() => setShareOpen(false)}>
                Cancel
              </button>
            </div>
          </section>
        </div>
      ) : null}

      {deleteOpen ? (
        <div className="scrim">
          <section className="dialog" role="dialog" aria-modal="true" aria-labelledby="delete-title">
            <h2 id="delete-title">Delete {call.title}?</h2>
            <p>
              You and {otherName ?? "the other person"} will both lose access straight away, and shared links stop working. The files are removed within 7 days. This cannot be undone.
            </p>
            <div className="row acts">
              <button
                className="btn danger"
                type="button"
                onClick={() =>
                  void fetch(`/api/calls/${call.id}`, { method: "DELETE" }).then(() => {
                    router.push("/home");
                  })
                }
              >
                Delete for both
              </button>
              <button className="btn" type="button" onClick={() => setDeleteOpen(false)}>
                Keep it
              </button>
            </div>
          </section>
        </div>
      ) : null}

      {withdrawOpen ? (
        <div className="scrim">
          <section className="dialog" role="dialog" aria-modal="true" aria-labelledby="withdraw-title">
            <h2 id="withdraw-title">Change your choices</h2>
            <div className="note bad">
              <span>
                <strong>Withdraw my recording</strong>
                This hides the conversation from you and {otherName ?? "the other person"}, stops any shared links, and deletes the files within 7 days. It cannot be undone, and copies already downloaded stay with whoever has them.
              </span>
            </div>
            <div className="row acts">
              <button
                className="btn danger"
                type="button"
                onClick={() =>
                  void fetch(`/api/calls/${call.id}/consents`, {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({
                      noticeVersion: "2027-01",
                      noticeLocale: "en",
                      adultConfirmed: true,
                      decisions: [{ purpose: "recording", decision: "withdrawn" }],
                    }),
                  }).then(() => router.push("/home"))
                }
              >
                Withdraw my recording
              </button>
              <button className="btn" type="button" onClick={() => setWithdrawOpen(false)}>
                Cancel
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </div>
  );
}
