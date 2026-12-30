"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/ui/auth-client";
import { authErrorMessage, oauthErrorMessage } from "@/ui/auth-errors";
import { signInPath } from "@/ui/safe-next";
import { GoogleMark } from "@/ui/SiteChrome";

export function SignInForm({
  googleEnabled,
  oauthError,
  nextPath = "/home",
}: {
  googleEnabled: boolean;
  oauthError?: string;
  nextPath?: string;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(
    oauthErrorMessage(oauthError),
  );
  const [pending, setPending] = useState(false);

  return (
    <>
      {googleEnabled ? (
        <button
          className="btn wide"
          style={{ background: "var(--surface)" }}
          type="button"
          onClick={() =>
            authClient.signIn.social({
              provider: "google",
              callbackURL: nextPath,
              errorCallbackURL: signInPath(nextPath),
            })
          }
        >
          <GoogleMark />
          Continue with Google
        </button>
      ) : null}
      <form
        className="stack"
        onSubmit={async (event) => {
          event.preventDefault();
          setPending(true);
          setError(null);
          const result = await authClient.signIn.email({
            email,
            password,
            callbackURL: nextPath,
          });
          setPending(false);
          if (result.error) {
            setError(
              authErrorMessage(
                result.error,
                "That email and password don't match. Try again or reset your password.",
              ),
            );
            return;
          }
          router.push(nextPath);
          router.refresh();
        }}
      >
        <p className="soft">Or use your email</p>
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
        <div className={error ? "field bad" : "field"}>
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "sign-in-error" : undefined}
            required
          />
          {error ? (
            <span className="err" id="sign-in-error">
              {error}
            </span>
          ) : null}
        </div>
        <button className="btn primary wide" disabled={pending}>
          Sign in
        </button>
      </form>
    </>
  );
}
