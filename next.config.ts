import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Whole app is per-user and dynamic, so the classic dynamic model is simpler here.
  cacheComponents: false,
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  serverExternalPackages: ["@react-pdf/renderer", "yahoo-finance2"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
