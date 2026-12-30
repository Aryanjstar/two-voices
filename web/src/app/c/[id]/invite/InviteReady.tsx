"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { CopyButton } from "@/ui/CopyButton";
import { EmailInvite } from "./EmailInvite";

export function InviteReady({
  callId,
  title,
  languageLabel,
  expiresLabel,
  inviteUrl,
  message,
}: {
  callId: string;
  title: string;
  languageLabel: string;
  expiresLabel: string;
  inviteUrl: string;
  message: string;
}) {
  const router = useRouter();
  const fullMessage = `${message}\n${inviteUrl}`;
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(fullMessage)}`;

  return (
    <div className="job stack lg">
      <div className="stack">
        <h1>Now send this to one person</h1>
        <p className="soft">
          {title}, in {languageLabel}. Start it any time before {expiresLabel}.
        </p>
      </div>
      <div className="stack">
        <blockquote className="msg">
          {message}
          <br />
          <span className="u">{inviteUrl.replace(/^https?:\/\//, "")}</span>
        </blockquote>
        <EmailInvite callId={callId} />
        <div className="row acts">
          <a className="btn" href={whatsapp}>
            Send on WhatsApp
          </a>
          <CopyButton text={fullMessage} label="Copy message" />
          <CopyButton text={inviteUrl} label="Copy link only" />
        </div>
      </div>
      <div className="stack">
        <h2>When you&apos;re both free</h2>
        <p>
          Open the lobby and wait for them there. Pick a time together first,
          because we don&apos;t send reminders.
        </p>
        <div className="row acts">
          <Link className="btn" href={`/c/${callId}/lobby`}>
            Go to the lobby
          </Link>
          <button
            className="link"
            type="button"
            onClick={async () => {
              await fetch(`/api/calls/${callId}/cancel`, { method: "POST" });
              router.push("/home");
              router.refresh();
            }}
          >
            Cancel this conversation
          </button>
        </div>
      </div>
    </div>
  );
}
