import { Suspense } from "react";
import Link from "next/link";
import { googleSignInEnabled } from "@/server/auth";
import { getInvite } from "@/server/calls/service";
import { redirectIfSignedIn } from "@/server/signed-in";
import { SiteFooter, SiteHeader } from "@/ui/SiteChrome";
import { InvitedSeats, SignUpSeats } from "@/ui/Seats";
import { inviteCodeFromNext, safeNextPath } from "@/ui/safe-next";
import { SignUpForm } from "./SignUpForm";

async function SignUpContent({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const nextPath = safeNextPath(params.next);
  await redirectIfSignedIn(nextPath);
  const inviteCode = inviteCodeFromNext(nextPath);
  const invite = inviteCode ? await getInvite(inviteCode) : null;
  const signInHref =
    nextPath === "/home"
      ? "/sign-in"
      : `/sign-in?next=${encodeURIComponent(nextPath)}`;

  return (
    <>
      <SiteHeader
        nav={
          <Link className="link" href={signInHref}>
            Sign in
          </Link>
        }
      />
      <main>
        <div className="page split">
          <div className="job stack lg">
            <div className="stack">
              <h1>Create your account</h1>
              {invite ? (
                <p className="soft">
                  {`${invite.hostFirstName} invited you to talk. You'll go back to the invite afterwards.`}
                </p>
              ) : null}
            </div>
            <SignUpForm
              googleEnabled={googleSignInEnabled()}
              nextPath={nextPath}
            />
            <p className="sm soft">
              By continuing you accept the{" "}
              <Link href="/privacy">privacy notice</Link>.
            </p>
          </div>
          {invite ? (
            <InvitedSeats hostName={invite.hostFirstName} />
          ) : (
            <SignUpSeats />
          )}
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

export default function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  return (
    <Suspense fallback={<p className="page main">Loading.</p>}>
      <SignUpContent searchParams={searchParams} />
    </Suspense>
  );
}
