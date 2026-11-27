import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  serverExternalPackages: ["@node-rs/argon2", "pg"],
  // Receipt and migration paths are built at runtime, which makes the build
  // think it needs the whole project folder. It doesn't.
  outputFileTracingExcludes: {
    "*": ["./src/**", "./*.json", "./*.ts", "./*.mjs", "./*.tsbuildinfo", "./LICENSE", "./.env.example", "./.*ignore"],
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
