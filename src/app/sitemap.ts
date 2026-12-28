import type { MetadataRoute } from "next";
import { isReviewSurfaceEnabled } from "@/lib/review-gate";

/**
 * Emits ONLY confirmed indexable public pages.
 * Excludes /review, /for-venues/apply (noindex), temporary searches,
 * and unverified/empty S03 sport/city combinations until live inventory is verified.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  if (isReviewSurfaceEnabled()) {
    return [];
  }

  const baseUrl = process.env.SUFFARA_PUBLIC_SITE_URL?.replace(/\/+$/, "") || "";
  if (!baseUrl) {
    return [];
  }

  return [
    { url: `${baseUrl}/` },
    { url: `${baseUrl}/en` },
    { url: `${baseUrl}/about` },
    { url: `${baseUrl}/en/about` },
    { url: `${baseUrl}/contact` },
    { url: `${baseUrl}/en/contact` },
    { url: `${baseUrl}/for-venues` },
    { url: `${baseUrl}/en/for-venues` },
  ];
}
