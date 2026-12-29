import { Suspense } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/server/auth";
import { getCallFor } from "@/server/calls/service";
import { AccountMenu } from "@/ui/AccountMenu";
import { SiteFooter, SiteHeader } from "@/ui/SiteChrome";
import { ResultClient } from "./ResultClient";
import "./result.css";

async function ResultContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) redirect("/sign-in");
  const { id } = await params;
  const call = await getCallFor(session.user.id, id);
  if (!call) notFound();
  if (call.status === "open" || call.status === "live") {
    redirect(`/c/${id}/lobby`);
  }
  return (
    <>
      <SiteHeader nav={<AccountMenu name={session.user.name} />} />
      <main>
        <div className="page main">
          <ResultClient call={call} />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

export default function ResultPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<p className="page main">Loading.</p>}>
      <ResultContent params={params} />
    </Suspense>
  );
}
