"use client";

import { useEffect, useState } from "react";

type Shared = {
  title: string;
  allowDownload: boolean;
  files: { id: string; kind: string; url: string }[];
  turns: {
    idx: number;
    startMs: number;
    text: string;
    displayName: string;
    seat: string;
  }[];
};

export function SharedClient({ token }: { token: string }) {
  const [data, setData] = useState<Shared | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    void fetch(`/api/s/${token}`)
      .then(async (response) => {
        if (!response.ok) {
          setMissing(true);
          return;
        }
        setData((await response.json()) as Shared);
      })
      .catch(() => setMissing(true));
  }, [token]);

  if (missing) {
    return (
      <main className="page main">
        <h1>This link is not available</h1>
        <p>Ask the person who sent it for a new one.</p>
      </main>
    );
  }
  if (!data) return <main className="page main">Loading.</main>;
  const stereo = data.files.find((file) => file.kind === "stereo");
  const video = data.files.find((file) => file.kind === "video");
  return (
    <main className="page main stack lg">
      <h1>{data.title}</h1>
      {stereo ? <audio src={stereo.url} controls /> : null}
      {video ? <video src={video.url} controls /> : null}
      {data.allowDownload ? (
        <ul className="dl">
          {data.files.map((file) => (
            <li key={file.id}>
              <a href={file.url} download>
                {file.kind}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
      <h2>Transcript</h2>
      {data.turns.length === 0 ? (
        <p className="soft">No transcript on this link.</p>
      ) : (
        <ol className="turns">
          {data.turns.map((turn) => (
            <li key={turn.idx} className={turn.seat === "b" ? "b" : ""}>
              <strong>{turn.displayName}</strong> {turn.text}
            </li>
          ))}
        </ol>
      )}
    </main>
  );
}
