import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/server/auth";
import { AccountMenu } from "@/ui/AccountMenu";
import { SiteFooter, SiteHeader } from "@/ui/SiteChrome";

async function HomeContent() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) redirect("/sign-in");

  return (
    <>
      <SiteHeader nav={<AccountMenu name={session.user.name} />} />
      <main>
        <div className="page main stack lg">
          <h1>Conversations</h1>
          <p className="soft">
            No conversations yet. Create one and send the link to the person you
            want to talk to.
          </p>
        </div>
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
