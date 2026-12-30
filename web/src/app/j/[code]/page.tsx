import { Suspense } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/server/auth";
import { CallFailure } from "@/server/calls/errors";
import {
  acceptInvite,
  getCallForInvite,
  getInvite,
  isInAppBrowser,
  languageLabel,
} from "@/server/calls/service";
import { getEnv } from "@/server/env";
import { HostFigure } from "@/ui/Seats";
import { LinkProblem } from "@/ui/LinkProblem";
import { signInPath } from "@/ui/safe-next";
import { SiteFooter, SiteHeader } from "@/ui/SiteChrome";
import { InAppNotice } from "./InAppNotice";
import { JoinButton } from "./JoinButton";
import "./invite.css";

function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
  });
}

async function InviteOpenContent({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ welcome?: string }>;
}) {
  const { code } = await params;
  const { welcome } = await searchParams;
  const headerList = await headers();
  const inviteUrl = `${getEnv().APP_URL}/j/${code}`;
  const signInNext = `/j/${code}?welcome=1`;
  const session = await auth.api.getSession({ headers: headerList });

  if (isInAppBrowser(headerList.get("user-agent"))) {
    return (
      <>
        <SiteHeader nav={null} />
        <main>
          <InAppNotice url={inviteUrl} />
        </main>
        <SiteFooter />
      </>
    );
  }

  const invite = await getInvite(code);
  if (!invite) {
    return (
      <LinkProblem
        name={session?.user.name}
        title="We can't find this conversation"
        lead="Check that you copied the whole link, or ask the person who sent it."
      />
    );
  }
  // The two people in the call always get back in: lobby, or result once it ended.
  const existing = session?.user
    ? await getCallForInvite(session.user.id, code)
    : null;
  if (existing?.status === "ended") redirect(`/c/${existing.id}`);
  if (invite.status === "expired") {
    return (
      <LinkProblem
        name={session?.user.name}
        title="This link has expired"
        lead={`It was meant for a call before ${formatDay(invite.expiresAt)}. Ask ${invite.hostFirstName} for a new link.`}
      />
    );
  }
  if (invite.status === "cancelled" || invite.status === "ended") {
    return (
      <LinkProblem
        name={session?.user.name}
        title="This conversation has ended"
        lead={
          session?.user
            ? "If you took part, you can find it under your conversations."
            : "If you took part, sign in with the same account to open it."
        }
        signInNext={signInNext}
      />
    );
  }

  if (session?.user) {
    if (existing) redirect(`/c/${existing.id}/lobby`);
    if (!invite.seatFree) {
      return (
        <LinkProblem
          name={session.user.name}
          title="This conversation is full"
          lead="Two people have already joined. If you were meant to be one of them, check that you signed in with the right account."
        />
      );
    }
    // Already signed in when they opened the link: take the seat and go straight
    // to the lobby. After a fresh sign-in they see who invited them first.
    if (!welcome) {
      let callId: string | null = null;
      try {
        callId = (await acceptInvite(session.user.id, code)).call.id;
      } catch (error) {
        if (!(error instanceof CallFailure)) throw error;
      }
      if (callId) redirect(`/c/${callId}/lobby`);
    }
  } else if (!invite.seatFree) {
    return (
      <LinkProblem
        title="Two people have already joined"
        lead="If you are one of them, sign in with the same account to go back in."
        signInNext={signInNext}
      />
    );
  }

  return (
    <>
      <SiteHeader
        nav={
          session?.user ? (
            <Link className="link" href="/home">
              Conversations
            </Link>
          ) : null
        }
      />
      <main>
        <div className="page split people-first">
          <div className="job stack lg">
            <div className="stack">
              <h1>{invite.hostFirstName} invited you to talk</h1>
              <p className="lead">
                {invite.title}, in {languageLabel(invite.language)}. Just the two
                of you, on video or voice.
              </p>
            </div>
            <div className="row acts">
              {session?.user ? (
                <JoinButton code={code} />
              ) : (
                <Link className="btn primary" href={signInPath(signInNext)}>
                  Sign in to join
                </Link>
              )}
            </div>
            <ul className="facts">
              <li>
                <span>
                  <strong>You choose about recording</strong>
                  Nothing is recorded unless you both say yes. You can say no and
                  still talk.
                </span>
              </li>
              <li>
                <span>
                  <strong>You get everything too</strong>
                  The same audio, video and transcript as {invite.hostFirstName}.
                </span>
              </li>
              <li>
                <span>
                  <strong>Best on a laptop with wired headphones</strong>
                  A phone works, at lower quality.
                </span>
              </li>
            </ul>
            <p className="sm soft">
              Start before {formatDay(invite.expiresAt)}. If you get cut off,
              open this link again.
            </p>
          </div>
          <div
            className="people seats"
            role="img"
            aria-label={`${invite.hostFirstName} is in the first seat. The second seat is yours`}
          >
            <div className="seat a">
              <HostFigure />
              <span className="tag">{invite.hostFirstName}</span>
            </div>
            <div className="seat b empty">
              <span>Your seat</span>
            </div>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

export default function InviteOpenPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ welcome?: string }>;
}) {
  return (
    <Suspense fallback={<p className="page main">Loading.</p>}>
      <InviteOpenContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
