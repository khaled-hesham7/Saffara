// Strictly typed SVGR component declaration matching @svgr/webpack default exportType.
declare module "*.svg" {
  import type * as React from "react";

  export type SvgComponent = React.FunctionComponent<
    React.SVGProps<SVGSVGElement> & { title?: string }
  >;

  const SvgDefault: SvgComponent;
  export default SvgDefault;
}
