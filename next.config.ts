import type { NextConfig } from "next";

const pyServiceUrl = process.env.PY_SERVICE_URL ?? "http://127.0.0.1:8000";

const nextConfig: NextConfig = {
  // Whole app is per-user and dynamic, so the classic dynamic model is simpler here.
  cacheComponents: false,
  serverExternalPackages: ["@react-pdf/renderer", "yahoo-finance2"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return [{ source: "/api/py/:path*", destination: `${pyServiceUrl}/api/py/:path*` }];
  },
};

export default nextConfig;
