import { afterEach, expect, test, vi } from "vitest";

vi.hoisted(() => {
  process.env.RESEND_API_KEY = "test-value";
  process.env.EMAIL_FROM = "Two Voices <test@example.com>";
});

import { sendInviteEmail } from "@/server/email";

afterEach(() => vi.restoreAllMocks());

test("1.25 two invites to one address stay separate, with the Join button first", async () => {
  const sent: { subject: string; html: string; headers: Record<string, string> }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
    sent.push(JSON.parse(String(init?.body)));
    return Response.json({ id: "test" });
  });
  const invite = {
    to: "kabir@example.com",
    url: "https://example.com/j/one",
    hostName: "Asha Rao",
    title: "Weekend plans",
    language: "Hinglish",
    expires: "6 January",
  };
  await sendInviteEmail(invite);
  await sendInviteEmail(invite);

  expect(sent).toHaveLength(2);
  const [first, second] = sent;
  expect(first!.subject).toBe("Asha Rao invited you to talk: Weekend plans");
  expect(first!.headers["X-Entity-Ref-ID"]).toBeTruthy();
  expect(first!.headers["X-Entity-Ref-ID"]).not.toBe(second!.headers["X-Entity-Ref-ID"]);
  expect(first!.html.indexOf("Join the conversation")).toBeLessThan(
    first!.html.indexOf("Just the two of you"),
  );
});
