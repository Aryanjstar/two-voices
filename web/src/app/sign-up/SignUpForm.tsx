"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { passwordProblems } from "@/server/password";
import { authClient } from "@/ui/auth-client";
import { authErrorMessage } from "@/ui/auth-errors";
import { PasswordRules } from "@/ui/PasswordRules";
import { signInPath } from "@/ui/safe-next";
import { GoogleMark } from "@/ui/SiteChrome";

export function SignUpForm({
  googleEnabled,
  nextPath = "/home",
}: {
  googleEnabled: boolean;
  nextPath?: string;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
          if (passwordProblems(password).length > 0) {
            setError("Choose a stronger password.");
            return;
          }
          setPending(true);
          setError(null);
          const result = await authClient.signUp.email({
            name,
            email,
            password,
            callbackURL: nextPath,
          });
          setPending(false);
          if (result.error) {
            setError(
              authErrorMessage(result.error, "Check the form and try again."),
            );
            return;
          }
          router.push(`/check-email?email=${encodeURIComponent(email)}&next=${encodeURIComponent(nextPath)}`);
        }}
      >
        <p className="soft">Or use your email. We&apos;ll send a link to confirm it.</p>
        <label className="field">
          Name
          <input
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />
          <span className="sm soft">The other person sees this.</span>
        </label>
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
        <div className="field">
          <label htmlFor="password">Password</label>
          <div className="join">
            <input
              id="password"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              aria-describedby="password-rules"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
            <button
              className="btn"
              type="button"
              onClick={() => setShow((value) => !value)}
            >
              {show ? "Hide" : "Show"}
            </button>
          </div>
        </div>
        <PasswordRules password={password} id="password-rules" />
        {error ? <p className="err">{error}</p> : null}
        <button className="btn primary wide" disabled={pending}>
          Create account
        </button>
      </form>
    </>
  );
}
