import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { resolveWebSecurityHeaders } from "./src/lib/security-headers";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const publicApiUrl = process.env.NEXT_PUBLIC_API_URL ?? process.env.VIF_PUBLIC_API_URL ?? "";
const securityHeaders = Object.entries(
  resolveWebSecurityHeaders({ ...process.env, NEXT_PUBLIC_API_URL: publicApiUrl }),
).map(([key, value]) => ({
  key,
  value,
}));

const nextConfig: NextConfig = {
  // Docker production builds opt into standalone output; local Windows builds
  // avoid symlink EPERM failures in .next/standalone by leaving it off.
  ...(process.env.VIF_STANDALONE === "1" ? { output: "standalone" as const } : {}),
  reactStrictMode: true,
  poweredByHeader: false,
  env: {
    // Expose the build-time browser API URL under Next's public prefix; VIF_PUBLIC_API_URL is the self-host alias.
    NEXT_PUBLIC_API_URL: publicApiUrl,
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
};

export default withNextIntl(nextConfig);
