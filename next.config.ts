import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Allow images from any domain for the scraper
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**",
      },
      {
        protocol: "http",
        hostname: "**",
      },
    ],
  },
  // Required for sharp on serverless
  serverExternalPackages: ["sharp"],
};

export default nextConfig;
