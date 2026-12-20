import type { NextConfig } from "next";
const config: NextConfig = {
  distDir: process.env.TEST_PORT ? ".next-test" : ".next",
  poweredByHeader: false,
  outputFileTracingRoot: process.cwd(),
  devIndicators: false,
  experimental: { cpus: 2 },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "no-referrer" },
        ],
      },
    ];
  },
};
export default config;
