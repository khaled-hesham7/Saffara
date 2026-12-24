import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    // Disable Next.js static image imports so *.svg stays strictly typed by src/svg.d.ts
    // instead of being shadowed as `any` by next/image-types/global.
    disableStaticImages: true,
  },
  async redirects() {
    return [
      {
        source: "/ar",
        destination: "/",
        permanent: true,
      },
      {
        source: "/ar/:path+",
        destination: "/:path+",
        permanent: true,
      },
    ];
  },
  async rewrites() {
    return {
      afterFiles: [
        {
          source: "/",
          destination: "/ar",
        },
        {
          source:
            "/:path((?!ar(?:/|$)|en(?:/|$)|api(?:/|$)|_next(?:/|$)|images(?:/|$)|favicon\\.ico$|robots\\.txt$|sitemap\\.xml$|manifest\\.webmanifest$).*)",
          destination: "/ar/:path",
        },
      ],
    };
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
