import type { NextConfig } from "next";

/** Response headers every page and API response carries. The CSP (which needs a per-request nonce) is set in proxy.ts. */
const securityHeaders = [
  // Only ever talk to this host over HTTPS once seen over HTTPS (two years, subdomains included).
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  // Never embed the app in another site (clickjacking); CSP frame-ancestors says the same for modern browsers.
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // The app uses none of these browser features, so deny them to every embedded script.
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-DNS-Prefetch-Control", value: "off" },
];

/**
 * Hostinger's build container allows only a small number of threads. By default Next
 * forks one static-generation worker per CPU core of the build host, and each loads the
 * SWC native binding with its own thread pools, which blew past that limit. The Hostinger
 * build script sets LOW_RESOURCE_BUILD=1 (plus TOKIO/RAYON/UV thread caps) to build with
 * a single worker instead.
 */
const lowResourceBuild = process.env.LOW_RESOURCE_BUILD === "1";

const nextConfig: NextConfig = {
  // Everything here is behind a login and rendered per request, so the classic
  // dynamic-rendering model is used rather than Cache Components.
  // CSS goes through PostCSS (postcss.config.mjs); production builds use `next build --webpack`.

  // Do not advertise the framework in responses.
  poweredByHeader: false,

  ...(lowResourceBuild ? { experimental: { cpus: 1 } } : {}),

  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders },
      // API responses must never be cached by a browser or an intermediary.
      { source: "/api/(.*)", headers: [{ key: "Cache-Control", value: "no-store" }] },
      // The small screen logos: phones keep them for a week instead of asking again on every page.
      { source: "/brand/(.*)", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=86400" }] },
    ];
  },
};

export default nextConfig;
