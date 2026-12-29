"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function JoinButton({ code }: { code: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  return (
    <div className="stack">
      <button
        className="btn primary"
        type="button"
        disabled={pending}
        onClick={async () => {
          setPending(true);
          setError(null);
          const response = await fetch(`/api/invites/${code}/accept`, {
            method: "POST",
          });
          const body = (await response.json()) as {
            call?: { id: string };
            error?: { message: string };
          };
          setPending(false);
          if (!response.ok || !body.call) {
            setError(body.error?.message ?? "This conversation is full.");
            return;
          }
          router.push(`/c/${body.call.id}/lobby`);
          router.refresh();
        }}
      >
        Join this conversation
      </button>
      {error ? <p className="err">{error}</p> : null}
    </div>
  );
}
