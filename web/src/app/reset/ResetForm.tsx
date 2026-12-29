"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { passwordProblems } from "@/server/password";
import { authClient } from "@/ui/auth-client";
import { authErrorMessage } from "@/ui/auth-errors";
import { PasswordRules } from "@/ui/PasswordRules";

export function ResetForm({
  token,
  error,
}: {
  token?: string;
  error?: string;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(
    error ? "This reset link is no longer valid. Ask for a new one." : null,
  );
  const [pending, setPending] = useState(false);

  if (!token) {
    return (
      <>
        <div className="stack">
          <h1>Reset your password</h1>
          <p className="soft">
            Enter your email. If an account exists, we will send a link.
          </p>
        </div>
        <form
          className="stack"
          onSubmit={async (event) => {
            event.preventDefault();
            setPending(true);
            await authClient.requestPasswordReset({
              email,
              redirectTo: "/reset",
            });
            setPending(false);
            router.push(
              `/check-email?kind=reset&email=${encodeURIComponent(email)}`,
            );
          }}
        >
          <label className="field">
            Email
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
          </label>
          <button className="btn primary wide" disabled={pending}>
            Send reset link
          </button>
        </form>
      </>
    );
  }

  return (
    <>
      <div className="stack">
        <h1>Choose a new password</h1>
        <p className="soft">You&apos;ll be signed out on your other devices.</p>
      </div>
      <form
        className="stack"
        onSubmit={async (event) => {
          event.preventDefault();
          if (passwordProblems(password).length > 0) {
            setMessage("Choose a stronger password.");
            return;
          }
          setPending(true);
          const result = await authClient.resetPassword({
            newPassword: password,
            token,
          });
          setPending(false);
          if (result.error) {
            setMessage(
              authErrorMessage(result.error, "Could not save that password."),
            );
            return;
          }
          router.push("/sign-in");
        }}
      >
        <label className="field">
          New password
          <input
            type="password"
            autoComplete="new-password"
            aria-describedby="password-rules"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>
        <PasswordRules password={password} id="password-rules" />
        {message ? <p className="err">{message}</p> : null}
        <button className="btn primary wide" disabled={pending}>
          Save password
        </button>
      </form>
    </>
  );
}
