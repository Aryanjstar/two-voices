import { Suspense } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/server/auth";
import { getCallFor, languageLabel } from "@/server/calls/service";
import { AccountMenu } from "@/ui/AccountMenu";
import { SiteFooter, SiteHeader } from "@/ui/SiteChrome";
import { LinkProblem } from "@/ui/LinkProblem";

async function LobbyContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) redirect("/sign-in");
  const { id } = await params;
  const call = await getCallFor(session.user.id, id);
  if (!call) notFound();
  if (call.status === "expired") {
    return (
      <LinkProblem
        name={session.user.name}
        title="This link has expired"
        lead="Ask the person who sent it for a new link."
      />
    );
  }
  if (call.status === "cancelled" || call.status === "ended") {
    return (
      <LinkProblem
        name={session.user.name}
        title="This conversation has ended"
        lead="If you took part, you can find it under your conversations."
      />
    );
  }

  const role = call.seat === "a" ? "host" : "partner";
  return (
    <>
      <SiteHeader nav={<AccountMenu name={session.user.name} />} />
      <main>
        <div className="page main stack lg">
          <h1>{call.title}</h1>
          <p className="lead">
            You are the {role}. {languageLabel(call.language)}.
            {call.partnerName
              ? ` ${call.seat === "a" ? call.partnerName : call.hostName} is in this conversation.`
              : " Waiting for the other person."}
          </p>
          <p className="soft">
            Microphone checks and joining the call come next. You can leave this
            page and open the invite link again.
          </p>
          <div className="row acts">
            <Link className="btn" href="/home">
              Back to conversations
            </Link>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

export default function LobbyPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<p className="page main">Loading.</p>}>
      <LobbyContent params={params} />
    </Suspense>
  );
}
