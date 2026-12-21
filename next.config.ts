import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page in this app is personalised and auth-gated, so we render on each
  // request instead of using Cache Components / partial prerendering.
  cacheComponents: false,
  poweredByHeader: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      {
        // "Try the agent" listens through the microphone. Allowed for the whole organiser area, because
        // the policy comes with the page that was loaded first and in-app navigation keeps it.
        // The later rule wins over the one above.
        source: "/admin/:path*",
        headers: [{ key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=()" }],
      },
    ];
  },
};

export default nextConfig;
