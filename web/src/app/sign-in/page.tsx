import { Suspense } from "react";
import Link from "next/link";
import { googleSignInEnabled } from "@/server/auth";
import { getInvite } from "@/server/calls/service";
import { redirectIfSignedIn } from "@/server/signed-in";
import { SiteFooter, SiteHeader } from "@/ui/SiteChrome";
import { SignInSeats } from "@/ui/Seats";
import { safeNextPath } from "@/ui/safe-next";
import { SignInForm } from "./SignInForm";

function inviteCodeFromNext(nextPath: string): string | null {
  const match = nextPath.match(/^\/j\/([^/?#]+)/);
  return match?.[1] ?? null;
}

async function SignInContent({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const params = await searchParams;
  const nextPath = safeNextPath(params.next);
  await redirectIfSignedIn(nextPath);
  const inviteCode = inviteCodeFromNext(nextPath);
  const invite = inviteCode ? await getInvite(inviteCode) : null;
  const signUpHref =
    nextPath === "/home"
      ? "/sign-up"
      : `/sign-up?next=${encodeURIComponent(nextPath)}`;
  return (
    <>
      <SiteHeader
        nav={
          <Link className="link" href={signUpHref}>
            Create account
          </Link>
        }
      />
      <main>
        <div className="page split">
          <div className="job stack lg">
            <div className="stack">
              <h1>
                {invite
                  ? `Sign in to talk with ${invite.hostFirstName}`
                  : "Sign in"}
              </h1>
              <p className="soft">
                {invite
                  ? `You'll go straight to "${invite.title}" afterwards.`
                  : "Use Google or your email to continue."}
              </p>
            </div>
            <SignInForm
              googleEnabled={googleSignInEnabled()}
              oauthError={params.error}
              nextPath={nextPath}
            />
            <div className="row between">
              <Link className="link" href="/reset">
                Forgot password?
              </Link>
              <Link className="link" href={signUpHref}>
                Create account
              </Link>
            </div>
          </div>
          <SignInSeats />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

export default function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  return (
    <Suspense fallback={<p className="page main">Loading.</p>}>
      <SignInContent searchParams={searchParams} />
    </Suspense>
  );
}
