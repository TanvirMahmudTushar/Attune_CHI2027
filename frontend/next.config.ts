import type { NextConfig } from "next";

// On Vercel the API runs elsewhere (see render.yaml); without its address every screen would fail.
if (process.env.VERCEL && !process.env.ATTUNE_API_URL) {
  throw new Error("Set ATTUNE_API_URL in the Vercel project to the deployed Attune API, e.g. https://attune-api.onrender.com");
}

/** Where the Attune API (FastAPI, ../backend) runs. The browser reaches it through /v1 rewrites. */
const ATTUNE_API_URL = (process.env.ATTUNE_API_URL ?? "http://127.0.0.1:8000").replace(/\/$/, "");
/** Optional: a deployed API the browser calls directly (needs ATTUNE_CORS_ORIGINS on the API). */
const PUBLIC_API = (process.env.NEXT_PUBLIC_ATTUNE_API ?? "").replace(/\/$/, "");

const isProd = process.env.NODE_ENV === "production";

// No third-party origins at all: fonts are self-hosted, the language model is called server-side.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  // Paper explainer videos and captions come from the API (same origin through the rewrite).
  `media-src 'self'${PUBLIC_API ? ` ${new URL(PUBLIC_API).origin}` : ""}`,
  "font-src 'self'",
  `connect-src 'self'${PUBLIC_API ? ` ${new URL(PUBLIC_API).origin}` : ""}`,
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // Docker images use a self-contained server (see Dockerfile); `next start` is unchanged.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  experimental: {
    // Soft navigations wait and retry when the connection drops, instead of failing.
    useOffline: true,
    // The /v1 rewrite passes on only the first 10 MB of a request by default, which broke paper
    // uploads between 10 and 20 MB. Just above the API's own limit (ATTUNE_EXPLAINER_MAX_MB=20),
    // so the API answers oversized uploads with its clear 413.
    proxyClientMaxBodySize: "21mb",
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return [{ source: "/v1/:path*", destination: `${ATTUNE_API_URL}/v1/:path*` }];
  },
  async headers() {
    const security = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), interest-cohort=(), browsing-topics=()" },
      ...(isProd
        ? [
            { key: "Content-Security-Policy", value: csp },
            // Browsers ignore this on plain http, so local `next start` still works.
            { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
          ]
        : []),
    ];
    return [
      { source: "/:path*", headers: security },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }, { key: "Service-Worker-Allowed", value: "/" }] },
    ];
  },
};

export default nextConfig;
