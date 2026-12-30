export function safeNextPath(value: string | undefined): string {
  if (!value) return "/home";
  if (!value.startsWith("/") || value.startsWith("//")) return "/home";
  return value;
}

/** The sign-in page, remembering where the person was going. */
export function signInPath(nextPath: string): string {
  return nextPath === "/home"
    ? "/sign-in"
    : `/sign-in?next=${encodeURIComponent(nextPath)}`;
}

/** The invite code, when the person is on the way to an invite. */
export function inviteCodeFromNext(nextPath: string): string | null {
  return nextPath.match(/^\/j\/([^/?#]+)/)?.[1] ?? null;
}
