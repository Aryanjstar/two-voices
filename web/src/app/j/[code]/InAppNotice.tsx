"use client";

import { CopyButton } from "@/ui/CopyButton";

export function InAppNotice({ url }: { url: string }) {
  return (
    <div className="page main stack lg" style={{ maxWidth: 640 }}>
      <h1>Open this in Chrome or Safari</h1>
      <p className="lead">
        This browser cannot sign in with Google. Copy the link and open it in
        Chrome or Safari.
      </p>
      <CopyButton text={url} label="Copy link" />
    </div>
  );
}
