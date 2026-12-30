"use client";

import { useState, type FormEvent } from "react";

const PROBLEMS: Record<string, string> = {
  VALIDATION: "Check the email address and try again.",
  CONFLICT: "Someone has already joined, or this conversation has ended.",
  RATE_LIMITED: "That's enough emails for today. Send the link yourself instead.",
};

export function EmailInvite({ callId }: { callId: string }) {
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setSentTo(null);
    const fallback = "The email didn't go. Try again, or send the link yourself.";
    try {
      const response = await fetch(`/api/calls/${callId}/invite-email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (response.ok) {
        setSentTo(email.trim());
        setEmail("");
      } else {
        const body = (await response.json().catch(() => null)) as {
          error?: { code: string };
        } | null;
        setError(PROBLEMS[body?.error?.code ?? ""] ?? fallback);
      }
    } catch {
      setError(fallback);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="stack" onSubmit={send}>
      <label className="field">
        Partner&apos;s email
        <span className="mailrow">
          <input
            type="email"
            required
            maxLength={254}
            autoComplete="off"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <button className="btn primary" type="submit" disabled={busy}>
            {busy ? "Sending" : "Send invite"}
          </button>
        </span>
      </label>
      <div role="status">
        {sentTo ? (
          <p>
            Invite sent to <strong>{sentTo}</strong>. Ask them to check spam too.
          </p>
        ) : null}
        {error ? <p className="err">{error}</p> : null}
      </div>
    </form>
  );
}
