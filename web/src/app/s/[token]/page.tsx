import { Suspense } from "react";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/ui/SiteChrome";
import { SharedClient } from "./SharedClient";
import "../../c/[id]/result.css";

async function SharedContent({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <SharedClient token={token} />;
}

export default function SharedPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <>
      <SiteHeader
        nav={
          <Link className="link" href="/">
            About Two Voices
          </Link>
        }
      />
      <Suspense fallback={<p className="page main">Loading.</p>}>
        <SharedContent params={params} />
      </Suspense>
      <SiteFooter />
    </>
  );
}
