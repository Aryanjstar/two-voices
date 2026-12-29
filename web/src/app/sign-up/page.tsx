import Link from "next/link";
import { googleSignInEnabled } from "@/server/auth";
import { SiteFooter, SiteHeader } from "@/ui/SiteChrome";
import { SignUpSeats } from "@/ui/Seats";
import { SignUpForm } from "./SignUpForm";

export default function SignUpPage() {
  return (
    <>
      <SiteHeader
        nav={
          <Link className="link" href="/sign-in">
            Sign in
          </Link>
        }
      />
      <main>
        <div className="page split">
          <div className="job stack lg">
            <h1>Create your account</h1>
            <SignUpForm googleEnabled={googleSignInEnabled()} />
            <p className="sm soft">
              By continuing you accept the{" "}
              <Link href="/privacy">privacy notice</Link>.
            </p>
          </div>
          <SignUpSeats />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
