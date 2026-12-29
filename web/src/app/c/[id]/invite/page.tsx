import { Suspense } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/server/auth";
import {
  getCallFor,
  inviteMessage,
  languageLabel,
} from "@/server/calls/service";
import { AccountMenu } from "@/ui/AccountMenu";
import { HostFigure } from "@/ui/Seats";
import { SiteFooter, SiteHeader } from "@/ui/SiteChrome";
import { LinkProblem } from "@/ui/LinkProblem";
import { InviteReady } from "./InviteReady";
import "./invite.css";

function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
  });
}

async function InviteContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) redirect("/sign-in");
  const { id } = await params;
  const call = await getCallFor(session.user.id, id);
  if (!call) notFound();
  if (call.seat !== "a") redirect(`/c/${id}/lobby`);
  if (call.status === "expired") {
    return (
      <LinkProblem
        name={session.user.name}
        title="This link has expired"
        lead={`It was meant for a call before ${formatDay(call.inviteExpiresAt)}. Ask ${call.hostName.split(" ")[0]} for a new link.`}
      />
    );
  }
  if (call.status !== "open") {
    return (
      <LinkProblem
        name={session.user.name}
        title="This conversation has ended"
        lead="If you took part, you can find it under your conversations."
      />
    );
  }

  return (
    <>
      <SiteHeader nav={<AccountMenu name={session.user.name} />} />
      <main>
        <div className="page split">
          <InviteReady
            callId={call.id}
            title={call.title}
            languageLabel={languageLabel(call.language)}
            expiresLabel={formatDay(call.inviteExpiresAt)}
            inviteUrl={call.inviteUrl}
            message={inviteMessage(call.title, call.language)}
          />
          <div
            className="people seats"
            role="img"
            aria-label="You are in the first seat. The second is empty"
          >
            <div className="seat a">
              <HostFigure />
              <span className="tag">You</span>
            </div>
            <div className="seat b empty">
              <span>
                {call.partnerName ? call.partnerName : "Nobody has joined yet"}
              </span>
            </div>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

export default function InviteReadyPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<p className="page main">Loading.</p>}>
      <InviteContent params={params} />
    </Suspense>
  );
}
