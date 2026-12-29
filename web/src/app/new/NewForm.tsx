"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function NewForm() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [language, setLanguage] = useState("hinglish");
  const [kind, setKind] = useState("sample");
  const [topic, setTopic] = useState("");
  const [keyWords, setKeyWords] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <form
      className="stack lg"
      onSubmit={async (event) => {
        event.preventDefault();
        setPending(true);
        setError(null);
        const response = await fetch("/api/calls", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            title,
            kind,
            language,
            topic: topic.trim() || null,
            keyWords: keyWords
              .split(",")
              .map((word) => word.trim())
              .filter(Boolean),
          }),
        });
        const body = (await response.json()) as {
          call?: { id: string };
          error?: { message: string };
        };
        setPending(false);
        if (!response.ok || !body.call) {
          setError(body.error?.message ?? "Check the form and try again.");
          return;
        }
        router.push(`/c/${body.call.id}/invite`);
        router.refresh();
      }}
    >
      <label className="field">
        Title
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          required
          maxLength={120}
        />
        <span className="sm soft">Your partner sees this.</span>
      </label>
      <fieldset>
        <legend className="small">Language you&apos;ll speak</legend>
        <div className="opts">
          {[
            ["hi", "Hindi"],
            ["hinglish", "Hinglish"],
            ["en", "English"],
          ].map(([value, label]) => (
            <label key={value}>
              <input
                type="radio"
                name="language"
                checked={language === value}
                onChange={() => setLanguage(value)}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="small">What is it for?</legend>
        <div className="opts">
          {[
            ["sample", "Speech sample"],
            ["interview", "Interview"],
          ].map(([value, label]) => (
            <label key={value}>
              <input
                type="radio"
                name="kind"
                checked={kind === value}
                onChange={() => setKind(value)}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="field">
        <span>
          Topic <span className="soft">(optional)</span>
        </span>
        <input
          value={topic}
          onChange={(event) => setTopic(event.target.value)}
          maxLength={300}
        />
        <span className="sm soft">
          Shown to both of you during the call, in case you run out of things to
          say.
        </span>
      </label>
      <label className="field">
        <span>
          Names and unusual words <span className="soft">(optional)</span>
        </span>
        <input
          value={keyWords}
          onChange={(event) => setKeyWords(event.target.value)}
        />
        <span className="sm soft">Helps the transcript spell them correctly.</span>
      </label>
      {error ? <p className="err">{error}</p> : null}
      <button className="btn primary wide" disabled={pending}>
        Create and get link
      </button>
    </form>
  );
}
