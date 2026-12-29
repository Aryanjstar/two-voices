import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/ui/SiteChrome";
import { PrivacyNotice } from "./PrivacyNotice";
import "./privacy.css";

export default function PrivacyPage() {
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
        <div className="page main stack xl">
          <PrivacyNotice />
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
