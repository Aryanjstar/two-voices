import { Suspense } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/server/auth";
import { languageLabel, listCallsFor } from "@/server/calls/service";
import { AccountMenu } from "@/ui/AccountMenu";
import { CopyButton } from "@/ui/CopyButton";
import { ResumeUploads } from "@/ui/ResumeUploads";
import { SignUpSeats } from "@/ui/Seats";
import { SiteFooter, SiteHeader } from "@/ui/SiteChrome";
import "./home.css";

function formatDay(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
  });
}

function statusLine(call: Awaited<ReturnType<typeof listCallsFor>>[number]) {
  if (call.status === "expired") return { title: "Expired", detail: "This link is no longer open" };
  if (call.status === "cancelled") return { title: "Cancelled", detail: "The host cancelled this conversation" };
  if (call.status === "ended") return { title: "Ended", detail: "Open to see what was kept" };
  if (!call.partnerName) {
    return { title: "Waiting for a partner", detail: "Nobody has joined yet" };
  }
  return {
    title: "Ready to start",
    detail:
      call.seat === "a"
        ? `With ${call.partnerName}`
        : `With ${call.hostName}`,
  };
}

async function HomeContent() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) redirect("/sign-in");
  const calls = await listCallsFor(session.user.id);

  return (
    <>
      <SiteHeader nav={<AccountMenu name={session.user.name} />} />
      <ResumeUploads userId={session.user.id} />
      <main>
        {calls.length === 0 ? (
          <div className="page split">
            <div className="job stack lg">
              <h1>Start your first conversation</h1>
              <p className="lead">
                Name it, send the link to one person, and talk. You both get the
                recording.
              </p>
              <div className="row acts">
                <Link className="btn primary" href="/new">
                  New conversation
                </Link>
              </div>
              <p className="soft">
                Were you invited? Open the link you were sent, and it will appear
                here too.
              </p>
            </div>
            <SignUpSeats />
          </div>
        ) : (
          <div className="page main">
            <div className="row between">
              <h1>Your conversations</h1>
              <Link className="btn primary" href="/new">
                New conversation
              </Link>
            </div>
            {calls
              .filter((call) => call.partnerInLobby && call.status !== "ended")
              .map((call) => {
                const name =
                  call.seat === "a" ? call.partnerName : call.hostName;
                return (
                  <section className="next" aria-label="Ready to start" key={call.id}>
                    <div>
                      <h2>{name} is waiting for you</h2>
                      <p>
                        {call.title}, in {languageLabel(call.language)}
                      </p>
                    </div>
                    <Link className="btn" href={`/c/${call.id}/lobby`}>
                      Join {name}
                    </Link>
                  </section>
                );
              })}
            <ul className="list">
              {calls.map((call) => {
                const status = statusLine(call);
                const href =
                  call.status === "ended"
                    ? `/c/${call.id}`
                    : call.status === "open" && call.seat === "a" && !call.partnerName
                      ? `/c/${call.id}/invite`
                      : `/c/${call.id}/lobby`;
                const partnerBit = call.partnerName
                  ? call.seat === "a"
                    ? `, with ${call.partnerName}`
                    : `, invited by ${call.hostName}`
                  : "";
                return (
                  <li key={call.id}>
                    <Link className="r" href={href}>
                      <span>
                        <strong>{call.title}</strong>
                        <span className="soft sm">
                          {languageLabel(call.language)}
                          {partnerBit}
                          {call.status === "open"
                            ? `. Start by ${formatDay(call.inviteExpiresAt)}`
                            : `. ${formatDay(call.createdAt)}`}
                        </span>
                      </span>
                      <span></span>
                      <span>
                        <strong>{status.title}</strong>
                        <span className="soft sm">{status.detail}</span>
                      </span>
                    </Link>
                    {call.seat === "a" && call.status === "open" ? (
                      <CopyButton text={call.inviteUrl} label="Copy link" />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </main>
      <SiteFooter />
    </>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={<p className="page main">Loading conversations.</p>}>
      <HomeContent />
    </Suspense>
  );
}
