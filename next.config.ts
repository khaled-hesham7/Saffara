import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // Disable Next.js static image imports so *.svg stays strictly typed by src/svg.d.ts
    // instead of being shadowed as `any` by next/image-types/global.
    disableStaticImages: true,
  },
  webpack(config) {
    config.module.rules.push({
      test: /\.svg$/,
      use: ["@svgr/webpack"],
    });
    return config;
  },
};

export default nextConfig;
