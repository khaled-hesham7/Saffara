// Strictly typed SVGR component declarations for *.svg imports via @svgr/webpack.
declare module "*.svg" {
  import type * as React from "react";

  export type SvgComponent = React.FunctionComponent<
    React.SVGProps<SVGSVGElement> & { title?: string }
  >;

  export const ReactComponent: SvgComponent;
  const SvgDefault: SvgComponent;
  export default SvgDefault;
}
