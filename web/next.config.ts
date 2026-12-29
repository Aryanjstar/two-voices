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

const livekitHost = hostFromUrl(process.env.LIVEKIT_URL);
const captureHost = blobHost(process.env.CAPTURE_ACCOUNT);
const egressHost = blobHost(process.env.EGRESS_ACCOUNT);

const connectSrc = ["'self'"];
if (livekitHost) {
  connectSrc.push(`https://${livekitHost}`, `wss://${livekitHost}`);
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
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  cacheComponents: true,
  partialPrefetching: true,
  agentRules: false,
  experimental: { agentUpgrade: false },
  images: { unoptimized: true },
  serverExternalPackages: ["drizzle-orm"],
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
