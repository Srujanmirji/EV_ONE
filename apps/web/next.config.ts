import type { NextConfig } from "next";
import { securityHeaders } from "./lib/security-headers";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  headers: async () => [{ source: "/:path*", headers: securityHeaders() }],
  // @evone/ui ships TypeScript source; Next compiles it with the app.
  transpilePackages: ["@evone/ui"],
};

export default nextConfig;
