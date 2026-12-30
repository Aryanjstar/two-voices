import { createHash } from "node:crypto";
import * as z from "zod";
import { sendInviteEmail } from "@/server/email";
import { log } from "@/server/log";
import { CallFailure } from "./errors";
import { getCallFor, hitRateLimit, languageLabel } from "./service";

const DAY_MS = 24 * 60 * 60 * 1000;
const inputSchema = z.object({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
});

// The address is used for this one email. It is never saved or logged; the
// limit per address keeps only a hash.
export async function emailInvite(
  userId: string,
  callId: string,
  input: unknown,
): Promise<void> {
  const call = await getCallFor(userId, callId);
  if (!call) throw new CallFailure("NOT_FOUND");
  if (call.seat !== "a") throw new CallFailure("FORBIDDEN", "HOST_ONLY");
  if (call.status !== "open") throw new CallFailure("CONFLICT", "CALL_ENDED");
  if (call.partnerName) throw new CallFailure("CONFLICT", "CALL_FULL");

  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) throw new CallFailure("VALIDATION", "INVALID_FIELD");
  const { email } = parsed.data;

  const address = createHash("sha256").update(email).digest("hex");
  await hitRateLimit(`invite-email:to:${address}`, DAY_MS, 5);
  await hitRateLimit(`invite-email:from:${userId}`, DAY_MS, 10);

  try {
    await sendInviteEmail({
      to: email,
      url: call.inviteUrl,
      hostName: call.hostName,
      title: call.title,
      language: languageLabel(call.language),
      expires: new Date(call.inviteExpiresAt).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
      }),
    });
  } catch {
    log("invite.email_failed", { call_id: call.id, level: "error" });
    throw new CallFailure("UNAVAILABLE");
  }
  log("invite.emailed", { call_id: call.id });
}
