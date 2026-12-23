import type { ComponentProps } from "react";

/** The secondary button of the open island (`Button` in Figma). */
export function Button(props: ComponentProps<"button">) {
  return <button type="button" className="button" {...props} />;
}
