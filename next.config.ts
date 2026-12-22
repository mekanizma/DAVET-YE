import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // All imagery is local under /public; skip the optimizer so the clone runs anywhere.
  images: { unoptimized: true },
  // Next streams <title>, canonical and hreflang into <body> for most visitors. Googlebot is not in
  // its default list, and Google reads canonical/hreflang only from <head>, so add it.
  htmlLimitedBots:
    /Googlebot|Google-InspectionTool|[\w-]+-Google|Google-[\w-]+|Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|TelegramBot|SkypeUriPreview|Yeti|googleweblight/i,
  // Pages render per request (signed-in header), so keep a visited page's data for 30 s in the
  // browser: going back and forth between menu pages does not wait for the server again.
  experimental: { staleTimes: { dynamic: 30 } },
  allowedDevOrigins: ["127.0.0.1", "172.28.240.1", "*.trycloudflare.com"],
  async redirects() {
    return [
      { source: "/", destination: "/tr", permanent: true },
    ];
  },
  async headers() {
    const security = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "geolocation=(), payment=(), usb=()" },
      { key: "X-DNS-Prefetch-Control", value: "on" },
    ];
    return [
      { source: "/:path*", headers: security },
      { source: "/media/uploads/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      { source: "/img/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=2592000" }] },
      { source: "/fonts/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
    ];
  },
};

export default nextConfig;
