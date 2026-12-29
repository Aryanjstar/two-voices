import { Suspense } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/server/auth";
import { getCallFor } from "@/server/calls/service";
import { LinkProblem } from "@/ui/LinkProblem";
import { CallClient } from "./CallClient";
import "./call.css";

async function CallContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) redirect("/sign-in");
  const { id } = await params;
  const call = await getCallFor(session.user.id, id);
  if (!call) notFound();
  if (call.status === "expired") {
    return (
      <LinkProblem
        name={session.user.name}
        title="This link has expired"
        lead="Ask the person who sent it for a new link."
      />
    );
  }
  if (call.status === "cancelled") {
    return (
      <LinkProblem
        name={session.user.name}
        title="This conversation has ended"
        lead="If you took part, you can find it under your conversations."
      />
    );
  }
  if (call.status === "ended") redirect(`/c/${id}`);
  return <CallClient call={call} />;
}

export default function CallPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<p className="page main">Loading.</p>}>
      <CallContent params={params} />
    </Suspense>
  );
}
