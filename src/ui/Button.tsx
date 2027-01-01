import type { ComponentProps, ReactElement } from "react";
import { Icon, type IconName } from "./Icon.tsx";

interface Props extends ComponentProps<"button"> {
  /** The light one: the main thing to do. There is one at a time, on the right. */
  primary?: boolean;
  /** The red one: something is lost by it. */
  danger?: boolean;
  /** An element when it becomes another one on the way. */
  icon?: IconName | ReactElement;
}

/** The buttons of the open island (`Button` in Figma): the secondary one unless told otherwise. */
export function Button({ primary, danger, icon, children, ...props }: Props) {
  return (
    <button type="button" className="button" data-primary={primary || undefined} data-danger={danger || undefined} {...props}>
      {typeof icon === "string" ? <Icon name={icon} /> : icon}
      {children}
    </button>
  );
}

/** A round button with only an icon; `label` is read by screen readers and shown under the pointer. */
export function IconButton({ icon, label, ...props }: ComponentProps<"button"> & { icon: IconName | ReactElement; label: string }) {
  return (
    <button type="button" className="icon-button" aria-label={label} title={label} {...props}>
      {typeof icon === "string" ? <Icon name={icon} /> : icon}
    </button>
  );
}
