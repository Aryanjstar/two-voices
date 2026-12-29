"use server";

import { headers } from "next/headers";
import { isPasswordCompromised } from "better-auth/plugins/haveibeenpwned";
import { auth } from "@/server/auth";
import { passwordProblems } from "@/server/password";

export async function addPassword(
  newPassword: string,
): Promise<{ ok: true } | { error: string }> {
  if (passwordProblems(newPassword).length > 0) {
    return { error: "Choose a stronger password." };
  }

  try {
    if (await isPasswordCompromised(newPassword)) {
      return {
        error: "This password has appeared in a public leak. Choose another.",
      };
    }
  } catch {
    return { error: "We couldn't check this password. Try again." };
  }

  try {
    await auth.api.setPassword({
      body: { newPassword },
      headers: await headers(),
    });
    return { ok: true };
  } catch {
    return { error: "Could not save that password." };
  }
}
