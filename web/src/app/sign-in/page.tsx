import { Suspense } from "react";
import Link from "next/link";
import { googleSignInEnabled } from "@/server/auth";
import { SiteFooter, SiteHeader } from "@/ui/SiteChrome";
import { SignInSeats } from "@/ui/Seats";
import { SignInForm } from "./SignInForm";

async function SignInContent({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  return (
    <>
      <SiteHeader
        nav={
          <Link className="link" href="/sign-up">
            Create account
          </Link>
        }
      />
      <main>
        <div className="page split">
          <div className="job stack lg">
            <div className="stack">
              <h1>Sign in</h1>
              <p className="soft">Use Google or your email to continue.</p>
            </div>
            <SignInForm
              googleEnabled={googleSignInEnabled()}
              oauthError={params.error}
            />
            <div className="row between">
              <Link className="link" href="/reset">
                Forgot password?
              </Link>
              <Link className="link" href="/sign-up">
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
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <Suspense fallback={<p className="page main">Loading.</p>}>
      <SignInContent searchParams={searchParams} />
    </Suspense>
  );
}
