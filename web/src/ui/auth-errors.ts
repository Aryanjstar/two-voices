export function authErrorMessage(
  error: { message?: string; status?: number; code?: string } | null,
  fallback: string,
): string {
  if (!error) return fallback;
  if (error.status === 429) return "Too many attempts. Try again in a minute.";
  if (error.message === "We couldn't check this password. Try again.") {
    return error.message;
  }
  if (error.code === "PASSWORD_COMPROMISED") {
    return "This password has appeared in a public leak. Choose another.";
  }
  if (error.code === "WEAK_PASSWORD") {
    return "Choose a stronger password.";
  }
  if (error.status === 403) {
    return "Confirm your email before signing in.";
  }
  if (
    error.code === "account_not_linked" ||
    error.message === "account not linked" ||
    error.message === "account_not_linked"
  ) {
    return "This email already has a password. Sign in with your password, then link Google from your account.";
  }
  return fallback;
}

export function oauthErrorMessage(error: string | undefined): string | null {
  if (!error) return null;
  if (error === "account_not_linked" || error === "account not linked") {
    return "This email already has a password. Sign in with your password, then link Google from your account.";
  }
  return "Google sign-in did not finish. Try again or use your email.";
}
