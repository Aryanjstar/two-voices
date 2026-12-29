import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/server/auth";

export async function currentSession() {
  return auth.api.getSession({ headers: await headers() });
}

export async function redirectIfSignedIn(nextPath: string): Promise<void> {
  const session = await currentSession();
  if (session?.user) redirect(nextPath);
}
