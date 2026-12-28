/**
 * Controls access to non-production internal review surfaces (M01–M04).
 * Never rely on `noindex` alone to hide internal review routes in production.
 * In production builds, the review surface returns HTTP 404 unless explicitly
 * opted in via SUFFARA_ENABLE_FOUNDATION_REVIEW="true".
 */
export function isReviewSurfaceEnabled(
  env: Readonly<Record<string, string | undefined>> = process.env
): boolean {
  return (
    (env.NODE_ENV !== "production" &&
      env.SUFFARA_ENABLE_FOUNDATION_REVIEW !== "false") ||
    env.SUFFARA_ENABLE_FOUNDATION_REVIEW === "true"
  );
}
