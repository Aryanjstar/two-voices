import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

function hostFromUrl(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    return new URL(value).host;
  } catch {
    return undefined;
  }
}

function blobHost(account: string | undefined): string | undefined {
  if (!account) return undefined;
  return `${account}.blob.core.windows.net`;
}

const livekitHost = hostFromUrl(process.env.LIVEKIT_URL) ?? "rtc.aryanjaiswal.in";
const captureHost = blobHost(process.env.CAPTURE_ACCOUNT);
const egressHost =
  blobHost(process.env.EGRESS_ACCOUNT) ??
  "chtalkegress54ad62e1.blob.core.windows.net";

const connectSrc = ["'self'"];
connectSrc.push(`https://${livekitHost}`, `wss://${livekitHost}`);
if (isDev) {
  connectSrc.push(`http://${livekitHost}`, `ws://${livekitHost}`);
  connectSrc.push("http://127.0.0.1:7880", "ws://127.0.0.1:7880");
}
if (livekitHost.startsWith("rtc.")) {
  const turnHost = `turn.${livekitHost.slice(4)}`;
  connectSrc.push(
    `https://${turnHost}`,
    `wss://${turnHost}`,
    `turns://${turnHost}:443`,
  );
}
if (captureHost) connectSrc.push(`https://${captureHost}`);
if (egressHost) connectSrc.push(`https://${egressHost}`);

const mediaSrc = ["'self'", "blob:"];
if (captureHost) mediaSrc.push(`https://${captureHost}`);
if (egressHost) mediaSrc.push(`https://${egressHost}`);

const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  `connect-src ${connectSrc.join(" ")}`,
  `media-src ${mediaSrc.join(" ")}`,
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  agentRules: false,
  experimental: { agentUpgrade: false },
  images: { unoptimized: true },
  serverExternalPackages: ["drizzle-orm", "livekit-server-sdk"],
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Permissions-Policy",
            value: "camera=(self), microphone=(self), geolocation=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
