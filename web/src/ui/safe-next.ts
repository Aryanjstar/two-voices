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
