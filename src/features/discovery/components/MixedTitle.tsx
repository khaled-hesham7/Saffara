import { Fragment } from "react";

const HAS_LATIN_RE = /[A-Za-z]/;
const HAS_ARABIC_RE = /[\u0600-\u06FF]/;

/**
 * Isolates mixed Arabic / English segments separated by " · " so Latin names
 * starting with digits (e.g. "7-a-side Court") never reorder under RTL BiDi.
 */
export function MixedTitle({ text }: { text: string }) {
  const parts = text.split(" · ");
  if (parts.length === 1) {
    const dir =
      HAS_LATIN_RE.test(text) && !HAS_ARABIC_RE.test(text)
        ? "ltr"
        : HAS_ARABIC_RE.test(text) && !HAS_LATIN_RE.test(text)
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
