import { Fragment } from "react";

const HAS_LATIN_RE = /[A-Za-z]/;
const HAS_ARABIC_RE = /[\u0600-\u06FF]/;

/**
 * Isolates mixed Arabic / English segments separated by " · " so Latin names
 * starting with digits (e.g. "7-a-side Court") never reorder under RTL BiDi.
 */
export function MixedTitle({ text }: { text: string }) {
  const parts = text.split(" · ");
  const hasLatin = HAS_LATIN_RE.test(text);
  const hasArabic = HAS_ARABIC_RE.test(text);

  // Keep pure-Arabic multi-segment titles inside a single RTL isolate so Arabic
  // reading order and the "·" separator never flip when wrapped inside English LTR.
  if (parts.length === 1 || (hasArabic && !hasLatin)) {
    const dir =
      hasLatin && !hasArabic
        ? "ltr"
        : hasArabic && !hasLatin
        ? "rtl"
        : "auto";
    return <bdi dir={dir}>{text}</bdi>;
  }

  return (
    <>
      {parts.map((part, idx) => {
        const dir =
          HAS_LATIN_RE.test(part) && !HAS_ARABIC_RE.test(part)
            ? "ltr"
            : HAS_ARABIC_RE.test(part) && !HAS_LATIN_RE.test(part)
            ? "rtl"
            : "auto";
        return (
          <Fragment key={`${idx}-${part}`}>
            {idx > 0 ? <span aria-hidden="true"> · </span> : null}
            <bdi dir={dir}>{part}</bdi>
          </Fragment>
        );
      })}
    </>
  );
}
