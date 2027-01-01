import { Icon } from "../../ui/Icon.tsx";

/** The icon of a button that copies: a tick for a moment once it did. */
export function CopyIcon({ copied }: { copied: boolean }) {
  return (
    <span className="copy-icon" data-copied={copied || undefined}>
      <Icon name="copy" />
      <Icon name="check" />
    </span>
  );
}
