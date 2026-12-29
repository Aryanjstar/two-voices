import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth, googleSignInEnabled } from "@/server/auth";
import { AccountMenu } from "@/ui/AccountMenu";
import { SiteFooter, SiteHeader } from "@/ui/SiteChrome";
import { AccountForm } from "./AccountForm";

async function AccountContent({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) redirect("/sign-in");

  const accounts = await auth.api.listUserAccounts({
    headers: await headers(),
  });
  const hasPassword = accounts.some(
    (account) => account.providerId === "credential",
  );
  const hasGoogle = accounts.some((account) => account.providerId === "google");

  return (
    <>
      <SiteHeader nav={<AccountMenu name={session.user.name} />} />
      <main>
        <div
          className="page main stack xl"
          style={{ maxWidth: 760, marginInline: "auto" }}
        >
          <h1>Your account</h1>
          <AccountForm
            name={session.user.name}
            email={session.user.email}
            hasPassword={hasPassword}
            hasGoogle={hasGoogle}
            googleEnabled={googleSignInEnabled()}
            linkError={params.error}
          />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}

export default function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <Suspense fallback={<p className="page main">Loading your account.</p>}>
      <AccountContent searchParams={searchParams} />
    </Suspense>
  );
}
