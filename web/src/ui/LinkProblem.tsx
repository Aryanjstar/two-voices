import Link from "next/link";
import { AccountMenu } from "@/ui/AccountMenu";
import { signInPath } from "@/ui/safe-next";
import { SiteFooter, SiteHeader } from "@/ui/SiteChrome";

export function LinkProblem({
  title,
  lead,
  name,
  signInNext,
}: {
  title: string;
  lead: string;
  name?: string;
  /** Where signing in should bring them back to. */
  signInNext?: string;
}) {
  const signInHref = signInPath(signInNext ?? "/home");
  return (
    <>
      <SiteHeader
        nav={
          name ? (
            <AccountMenu name={name} />
          ) : (
            <Link className="link" href={signInHref}>
              Sign in
            </Link>
          )
        }
      />
      <main>
        <div className="page main">
          <div className="stack xl" style={{ maxWidth: 640 }}>
            <h1>{title}</h1>
            <p className="lead">{lead}</p>
            <div className="row acts">
              {signInNext && !name ? (
                <Link className="btn primary" href={signInHref}>
                  Sign in to go back
                </Link>
              ) : (
                <Link className="btn" href="/home">
                  Go to your conversations
                </Link>
              )}
            </div>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
