import { captureMail, type MailMessage } from "@/server/mailbox";
import { getEnv } from "@/server/env";

type Content = { subject: string; text: string; html: string };

async function deliver(message: MailMessage, content: Content): Promise<void> {
  captureMail(message);

  const env = getEnv();
  if (env.RESEND_API_KEY && env.EMAIL_FROM && message.to) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: [message.to],
        ...content,
        // A different id each time keeps Gmail from joining two emails into one
        // thread and hiding the button of the second behind "...".
        headers: { "X-Entity-Ref-ID": crypto.randomUUID() },
      }),
    });
    if (!response.ok) {
      throw new Error("Could not send the email.");
    }
    return;
  }

  if (process.env.NODE_ENV !== "production") {
    console.log(
      `${message.kind === "invite" ? "Invite" : "Auth"} email link: ${message.url}`,
    );
  }
}

export async function sendAuthEmail(message: MailMessage): Promise<void> {
  const reset = message.kind === "reset";
  const action = reset ? "Reset password" : "Confirm email";
  await deliver(message, {
    subject: reset
      ? "Reset your Two Voices password"
      : "Confirm your Two Voices email",
    text: `${action}: ${message.url}`,
    html: `<p><a href="${message.url}">${action}</a></p>`,
  });
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

export type InviteEmail = {
  to: string;
  url: string;
  hostName: string;
  title: string;
  language: string;
  expires: string;
};

// The host's name and the title are typed by people, so they are escaped.
export function inviteEmailContent(invite: InviteEmail): Content {
  const host = invite.hostName.replace(/\s+/g, " ").trim().slice(0, 60);
  const title = invite.title.replace(/\s+/g, " ").trim();
  const about = `"${title}", in ${invite.language}. Just the two of you, on video or voice.`;
  const how = `Sign in with Google or your email to join, any time before ${invite.expires}. Nothing is recorded unless you both agree.`;
  const why = `${host} typed your address to send this one invite. If you don't know them, ignore it.`;
  const p = (text: string, style = "") =>
    `<p style="margin:0 0 16px;font-size:16px;line-height:1.5;${style}">${escapeHtml(text)}</p>`;
  return {
    subject: `${host} invited you to talk: ${title}`,
    text: `${host} invited you to talk\n\nJoin: ${invite.url}\n\n${about}\n\n${how}\n\n${why}`,
    html: `<div style="max-width:480px;padding:24px;font-family:Arial,sans-serif;color:#1B1F4B"><h1 style="margin:0 0 16px;font-size:24px">${escapeHtml(host)} invited you to talk</h1><p style="margin:0 0 20px"><a href="${escapeHtml(invite.url)}" style="display:inline-block;padding:14px 24px;border-radius:10px;background:#1B1F4B;color:#ffffff;font-size:16px;font-weight:bold;text-decoration:none">Join the conversation</a></p>${p(about)}${p(how)}${p(why, "color:#555A80;font-size:14px;")}</div>`,
  };
}

export async function sendInviteEmail(invite: InviteEmail): Promise<void> {
  await deliver(
    { kind: "invite", url: invite.url, to: invite.to },
    inviteEmailContent(invite),
  );
}
