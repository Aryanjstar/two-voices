"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { passwordProblems } from "@/server/password";
import { authClient } from "@/ui/auth-client";
import { authErrorMessage } from "@/ui/auth-errors";
import { PasswordRules } from "@/ui/PasswordRules";

export function AccountForm({
  name,
  email,
  hasPassword,
  hasGoogle,
  googleEnabled,
}: {
  name: string;
  email: string;
  hasPassword: boolean;
  hasGoogle: boolean;
  googleEnabled: boolean;
}) {
  const router = useRouter();
  const [nextName, setNextName] = useState(name);
  const [changingPassword, setChangingPassword] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  return (
    <>
      <section className="stack">
        <label className="field">
          Name
          <input
            value={nextName}
            onChange={(event) => setNextName(event.target.value)}
          />
        </label>
        <p>
          <strong>Email</strong>
          <br />
          {email}
        </p>
        <div className="row acts">
          <button
            className="btn primary"
            type="button"
            onClick={async () => {
              const result = await authClient.updateUser({ name: nextName });
              if (result.error) {
                setMessage("Could not save that name.");
                return;
              }
              setMessage("Name saved.");
              router.refresh();
            }}
          >
            Save name
          </button>
          {hasPassword ? (
            <button
              className="btn"
              type="button"
              onClick={() => setChangingPassword((value) => !value)}
            >
              Change password
            </button>
          ) : null}
        </div>
        {changingPassword ? (
          <form
            className="stack"
            onSubmit={async (event) => {
              event.preventDefault();
              if (passwordProblems(newPassword).length > 0) {
                setMessage("Choose a stronger password.");
                return;
              }
              const result = await authClient.changePassword({
                currentPassword,
                newPassword,
                revokeOtherSessions: true,
              });
              if (result.error) {
                setMessage(
                  authErrorMessage(
                    result.error,
                    "Could not change the password.",
                  ),
                );
                return;
              }
              setMessage("Password changed.");
              setChangingPassword(false);
            }}
          >
            <label className="field">
              Current password
              <input
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                required
              />
            </label>
            <label className="field">
              New password
              <input
                type="password"
                autoComplete="new-password"
                aria-describedby="password-rules"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                required
              />
            </label>
            <PasswordRules password={newPassword} id="password-rules" />
            <button className="btn primary">Save password</button>
          </form>
        ) : null}
        {message ? <p className="soft">{message}</p> : null}
      </section>
      <section
        className="stack"
        style={{ borderTop: "1px solid var(--line)", paddingTop: "var(--s5)" }}
      >
        <h2>Ways to sign in</h2>
        <div className="row between">
          <span>Email and password</span>
          <span className={hasPassword ? "ok" : "soft"}>
            {hasPassword ? "On" : "Off"}
          </span>
        </div>
        <div className="row between">
          <span>Google</span>
          {hasGoogle ? (
            <span className="ok">On</span>
          ) : googleEnabled ? (
            <button
              className="btn"
              type="button"
              onClick={() =>
                authClient.linkSocial({
                  provider: "google",
                  callbackURL: "/account",
                  errorCallbackURL: "/account",
                })
              }
            >
              Link Google
            </button>
          ) : (
            <span className="soft">Off</span>
          )}
        </div>
      </section>
      <section
        className="stack"
        style={{ borderTop: "1px solid var(--line)", paddingTop: "var(--s5)" }}
      >
        <h2>Leaving</h2>
        <p className="soft">
          To remove your account and conversations, write to the address in the{" "}
          <Link href="/privacy">privacy notice</Link>.
        </p>
        <div>
          <button
            className="btn"
            type="button"
            onClick={async () => {
              await authClient.signOut();
              router.push("/sign-in");
              router.refresh();
            }}
          >
            Sign out
          </button>
        </div>
      </section>
    </>
  );
}
