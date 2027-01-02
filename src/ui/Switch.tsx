import { Icon, type IconName } from "./Icon.tsx";

interface Props {
  icon?: IconName;
  label: string;
  /** A short remark beside the switch. */
  note?: string;
  on: boolean;
  onChange: (on: boolean) => void;
  /** It cannot be turned here; the note says why. */
  disabled?: boolean;
}

/** A setting that is on or off: a row with the `Switch` of Figma at its right end. The whole row turns it. */
export function SwitchRow({ icon, label, note, on, onChange, disabled }: Props) {
  return (
    <button type="button" role="switch" className="switch-row" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}>
      {icon && <Icon name={icon} />}
      <span>{label}</span>
      {note && <small>{note}</small>}
      <i aria-hidden />
    </button>
  );
}

/** The `Switch` of Figma by itself; `label` is read by screen readers and shown under the pointer. */
export function Switch({ label, on, onChange, disabled }: Pick<Props, "label" | "on" | "onChange" | "disabled">) {
  return (
    <button type="button" role="switch" className="switch" aria-checked={on} aria-label={label} title={label} disabled={disabled} onClick={() => onChange(!on)}>
      <i aria-hidden />
    </button>
  );
}
