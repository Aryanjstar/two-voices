"use client";

import { useEffect, useState } from "react";

type Shared = {
  title: string;
  allowDownload: boolean;
  files: { id: string; kind: string; name: string; url: string }[];
  turns: {
    idx: number;
    startMs: number;
    text: string;
    displayName: string;
    seat: string;
  }[];
};

function clock(ms: number): string {
  const total = Math.floor(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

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
  const pack = data.files.find((file) => file.kind === "pack");
  const others = data.files
    .filter((file) => file.kind !== "pack")
    .sort((one, two) => one.name.localeCompare(two.name));
  return (
    <main className="page main">
      <h1>{data.title}</h1>
      <div className="res">
        <div className="stack lg">
          <div className="stack">
            {stereo ? <audio className="full" src={stereo.url} controls /> : null}
            {video ? (
              <video className="full" src={video.url} controls preload="metadata" />
            ) : null}
          </div>
          <h2>Transcript</h2>
          {data.turns.length === 0 ? (
            <p className="soft">No transcript on this link.</p>
          ) : (
            <ol className="turns">
              {data.turns.map((turn) => (
                <li key={turn.idx} className={turn.seat === "b" ? "b" : ""}>
                  <div className="line">
                    <time>
                      {turn.displayName}, {clock(turn.startMs)}
                    </time>
                    {turn.text}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
        {data.allowDownload ? (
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
                {others.map((file) => (
                  <li key={file.id}>
                    <a href={file.url} download>
                      {file.name.replace(`${data.title} - `, "")}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          </aside>
        ) : null}
      </div>
    </main>
  );
}
