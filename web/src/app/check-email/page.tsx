import { Suspense } from "react";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/ui/SiteChrome";
import { PairSeats } from "@/ui/Seats";
import { CheckEmailActions } from "./CheckEmailActions";

async function CheckEmailContent({
  searchParams,
}: {
  searchParams: Promise<{ email?: string; kind?: string }>;
}) {
  const params = await searchParams;
  const email = params.email ?? "your email";
  const kind = params.kind === "reset" ? "reset" : "verify";

  return (
    <>
      <SiteHeader
        nav={
          <Link className="link" href="/sign-in">
            Sign in
          </Link>
        }
      />
      <main>
        <div className="page split">
          <div className="job stack lg">
            <h1>Check your email</h1>
            <p className="lead">
              We sent a link to <strong>{email}</strong>. Open it on this device
              to finish.
            </p>
            <p className="soft">It can take a minute. Look in spam too.</p>
            <CheckEmailActions email={params.email ?? ""} kind={kind} />
          </div>
          <PairSeats />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

export default function CheckEmailPage({
  searchParams,
}: {
  searchParams: Promise<{ email?: string; kind?: string }>;
}) {
  return (
    <Suspense fallback={<p className="page main">Loading.</p>}>
      <CheckEmailContent searchParams={searchParams} />
    </Suspense>
  );
}
