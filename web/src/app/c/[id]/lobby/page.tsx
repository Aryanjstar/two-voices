import { Suspense } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/server/auth";
import { loadNotice } from "@/server/calls/consent";
import { getCallFor, languageLabel } from "@/server/calls/service";
import { AccountMenu } from "@/ui/AccountMenu";
import { SiteFooter, SiteHeader } from "@/ui/SiteChrome";
import { LinkProblem } from "@/ui/LinkProblem";
import { LobbyClient } from "./LobbyClient";
import "./lobby.css";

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
  if (call.status === "cancelled") {
    return (
      <LinkProblem
        name={session.user.name}
        title="This conversation has ended"
        lead="If you took part, you can find it under your conversations."
      />
    );
  }
  if (call.status === "ended") redirect(`/c/${id}`);

  const otherName = call.seat === "a" ? call.partnerName : call.hostName;
  const [english, hindi] = await Promise.all([
    loadNotice("en"),
    loadNotice("hi"),
  ]);

  return (
    <>
      <SiteHeader nav={<AccountMenu name={session.user.name} />} />
      <main>
        <div className="page main stack lg">
          <div>
            <h1>{call.title}</h1>
            <p className="soft">
              {languageLabel(call.language)}
              {otherName ? `, with ${otherName}` : ""}.{" "}
              {otherName
                ? `${otherName} is invited.`
                : "Nobody has joined yet."}
            </p>
          </div>
          <LobbyClient call={call} english={english} hindi={hindi} />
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
