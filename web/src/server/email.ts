import { captureMail, type MailMessage } from "@/server/mailbox";
import { getEnv } from "@/server/env";

export async function sendAuthEmail(message: MailMessage): Promise<void> {
  captureMail(message);

  const env = getEnv();
  if (env.RESEND_API_KEY && env.EMAIL_FROM && message.to) {
    const subject =
      message.kind === "reset"
        ? "Reset your Two Voices password"
        : "Confirm your Two Voices email";
    const action = message.kind === "reset" ? "Reset password" : "Confirm email";
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: [message.to],
        subject,
        text: `${action}: ${message.url}`,
        html: `<p><a href="${message.url}">${action}</a></p>`,
      }),
    });
    if (!response.ok) {
      throw new Error("Could not send the email.");
    }
    return;
  }

  if (process.env.NODE_ENV !== "production") {
    console.log(`Auth email link: ${message.url}`);
  }
}
