import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/server/auth";
import { AccountMenu } from "@/ui/AccountMenu";
import { SignUpSeats } from "@/ui/Seats";
import { SiteFooter, SiteHeader } from "@/ui/SiteChrome";
import { NewForm } from "./NewForm";

async function NewContent() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) redirect("/sign-in");

  return (
    <>
      <SiteHeader nav={<AccountMenu name={session.user.name} />} />
      <main>
        <div className="page split">
          <div className="job stack lg">
            <h1>New conversation</h1>
            <NewForm />
          </div>
          <SignUpSeats />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

export default function NewPage() {
  return (
    <Suspense fallback={<p className="page main">Loading.</p>}>
      <NewContent />
    </Suspense>
  );
}
