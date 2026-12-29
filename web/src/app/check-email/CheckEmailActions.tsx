"use client";

import Link from "next/link";
import { useState } from "react";
import { authClient } from "@/ui/auth-client";

export function CheckEmailActions({
  email,
  kind,
}: {
  email: string;
  kind: "verify" | "reset";
}) {
  const [message, setMessage] = useState<string | null>(null);

  return (
    <div className="row acts">
      <button
        className="btn"
        type="button"
        onClick={async () => {
          if (!email) return;
          if (kind === "reset") {
            await authClient.requestPasswordReset({
              email,
              redirectTo: "/reset",
            });
          } else {
            await authClient.sendVerificationEmail({
              email,
              callbackURL: "/home",
            });
          }
          setMessage("Sent again.");
        }}
      >
        Send it again
      </button>
      <Link className="link" href={kind === "reset" ? "/reset" : "/sign-up"}>
        Use another email
      </Link>
      {message ? <p className="soft">{message}</p> : null}
    </div>
  );
}
