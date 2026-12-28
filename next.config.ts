import path from "node:path";
import { fileURLToPath } from "node:url";
import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants.js";

const CONFIG_DIR = path.dirname(fileURLToPath(import.meta.url));
const DISABLED_REVIEW_ENTRY = path.resolve(
  CONFIG_DIR,
  "src/components/showcase/ReviewShowcaseEntry.disabled.tsx"
);
const DISABLED_DISCOVERY_FIXTURES = path.resolve(
  CONFIG_DIR,
  "src/features/discovery/review/DiscoveryFixtureProvider.disabled.ts"
);
const DISABLED_APPLICATION_FIXTURES = path.resolve(
  CONFIG_DIR,
  "src/features/applications/review/ApplicationFixtureProvider.disabled.ts"
);
const DISABLED_AUTH_FIXTURES = path.resolve(
  CONFIG_DIR,
  "src/features/identity/review/AuthFixtureProvider.disabled.ts"
);

/**
 * Use Next.js's official phase argument (not process.env.NODE_ENV, which may be
 * unset when next.config.ts is evaluated during `next build`).
 */
export default function createNextConfig(phase: string): NextConfig {
  const isReviewBuildEnabled =
    (phase === PHASE_DEVELOPMENT_SERVER &&
      process.env.SUFFARA_ENABLE_FOUNDATION_REVIEW !== "false") ||
    process.env.SUFFARA_ENABLE_FOUNDATION_REVIEW === "true";

  return {
    // Local sign-in and registration actions receive credentials as arguments.
    logging: { serverFunctions: false, incomingRequests: false },
    experimental: {
      serverActions: {
        // Exact decimal ceiling matching MULTIPART_TRANSPORT_MAX_BYTES (4,500,000 bytes).
        // Note: Next.js parses "4.5mb" as 4.5 MiB (4,718,592 bytes), which exceeds the budget;
        // numeric 4_500_000 passes TypeScript SizeLimit, Zod config schema, and bytes.parse().
        bodySizeLimit: 4_500_000,
      },
    },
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
    webpack(config, context) {
      if (!isReviewBuildEnabled && context?.webpack?.NormalModuleReplacementPlugin) {
        config.plugins = config.plugins ?? [];
        config.plugins.push(
          new context.webpack.NormalModuleReplacementPlugin(
            /ReviewShowcaseEntry\.enabled(?:\.tsx)?$/,
            DISABLED_REVIEW_ENTRY
          ),
          new context.webpack.NormalModuleReplacementPlugin(
            /DiscoveryFixtureProvider\.enabled(?:\.ts)?$/,
            DISABLED_DISCOVERY_FIXTURES
          ),
          new context.webpack.NormalModuleReplacementPlugin(
            /ApplicationFixtureProvider\.enabled(?:\.ts)?$/,
            DISABLED_APPLICATION_FIXTURES
          ),
          new context.webpack.NormalModuleReplacementPlugin(
            /AuthFixtureProvider\.enabled(?:\.ts)?$/,
            DISABLED_AUTH_FIXTURES
          )
        );
      }
      config.module.rules.push({
        test: /\.svg$/,
        use: ["@svgr/webpack"],
      });
      return config;
    },
  };
}
