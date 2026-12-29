import { Suspense } from "react";
import { SharedClient } from "./SharedClient";

async function SharedContent({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  return <SharedClient token={token} />;
}

export default function SharedPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense fallback={<p className="page main">Loading.</p>}>
      <SharedContent params={params} />
    </Suspense>
  );
}
