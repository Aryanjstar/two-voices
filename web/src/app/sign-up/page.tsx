import { Suspense } from "react";
import Link from "next/link";
import { googleSignInEnabled } from "@/server/auth";
import { redirectIfSignedIn } from "@/server/signed-in";
import { SiteFooter, SiteHeader } from "@/ui/SiteChrome";
import { SignUpSeats } from "@/ui/Seats";
import { safeNextPath } from "@/ui/safe-next";
import { SignUpForm } from "./SignUpForm";

async function SignUpContent({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const params = await searchParams;
  const nextPath = safeNextPath(params.next);
  await redirectIfSignedIn(nextPath);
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
            <h1>Create your account</h1>
            <SignUpForm
              googleEnabled={googleSignInEnabled()}
              nextPath={nextPath}
            />
            <p className="sm soft">
              By continuing you accept the{" "}
              <Link href="/privacy">privacy notice</Link>.
            </p>
          </div>
          <SignUpSeats />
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
