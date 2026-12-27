import { Icon, type IconName } from "./Icon.tsx";

interface Props {
  icon?: IconName;
  label: string;
  /** A short remark beside the switch. */
  note?: string;
  on: boolean;
  onChange: (on: boolean) => void;
}

/** A setting that is on or off: a row with the `Switch` of Figma at its right end. The whole row turns it. */
export function SwitchRow({ icon, label, note, on, onChange }: Props) {
  return (
    <button type="button" role="switch" className="switch-row" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}>
      {icon && <Icon name={icon} />}
      <span>{label}</span>
      {note && <small>{note}</small>}
      <i aria-hidden />
    </button>
  );
}
