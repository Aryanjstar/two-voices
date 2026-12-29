import { createHash } from "node:crypto";

const LEAKED_PASSWORDS = new Set(["Password123!"]);
const originalFetch = globalThis.fetch.bind(globalThis);

function sha1Upper(value: string): string {
  return createHash("sha1").update(value).digest("hex").toUpperCase();
}

globalThis.fetch = async (input, init) => {
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url;

  if (url.startsWith("https://api.pwnedpasswords.com/range/")) {
    if (process.env.HIBP_DOWN === "1") {
      return new Response("unavailable", { status: 503 });
    }
    const prefix = url.slice("https://api.pwnedpasswords.com/range/".length);
    const lines: string[] = [];
    for (const password of LEAKED_PASSWORDS) {
      const hash = sha1Upper(password);
      if (hash.startsWith(prefix.toUpperCase())) {
        lines.push(`${hash.slice(5)}:42`);
      }
    }
    return new Response(lines.join("\r\n"), { status: 200 });
  }

  return originalFetch(input, init);
};
