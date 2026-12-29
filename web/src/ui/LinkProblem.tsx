import Link from "next/link";
import { AccountMenu } from "@/ui/AccountMenu";
import { SiteFooter, SiteHeader } from "@/ui/SiteChrome";

export function LinkProblem({
  title,
  lead,
  name,
}: {
  title: string;
  lead: string;
  name?: string;
}) {
  return (
    <>
      <SiteHeader
        nav={
          name ? (
            <AccountMenu name={name} />
          ) : (
            <Link className="link" href="/sign-in">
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
              <Link className="btn" href="/home">
                Go to your conversations
              </Link>
            </div>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
