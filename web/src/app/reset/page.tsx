import { Suspense } from "react";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/ui/SiteChrome";
import { PairSeats } from "@/ui/Seats";
import { ResetForm } from "./ResetForm";

async function ResetContent({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const params = await searchParams;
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
            <ResetForm token={params.token} error={params.error} />
          </div>
          <PairSeats />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

export default function ResetPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  return (
    <Suspense fallback={<p className="page main">Loading.</p>}>
      <ResetContent searchParams={searchParams} />
    </Suspense>
  );
}
