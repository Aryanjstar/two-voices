export type MailMessage = {
  kind: "verify" | "reset" | "invite";
  url: string;
  to?: string;
};

export const mailbox: MailMessage[] = [];

export function captureMail(message: MailMessage): void {
  if (
    process.env.AUTH_CAPTURE_EMAIL === "1" ||
    process.env.NODE_ENV !== "production"
  ) {
    mailbox.push(message);
  }
}
