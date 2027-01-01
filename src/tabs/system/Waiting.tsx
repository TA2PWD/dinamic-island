import { Icon, type IconName } from "../../ui/Icon.tsx";

interface Props {
  icon: IconName;
  title: string;
  detail: string;
}

/** One card that stands for what is still being read; what it gives way to comes out of it (`useSystemMoves`). */
export function Waiting({ icon, title, detail }: Props) {
  return (
    <div className="card waiting" data-tone="neutral" role="status">
      <span className="tile">
        <Icon name={icon} />
      </span>
      <strong>{title}</strong>
      <small>{detail}</small>
    </div>
  );
}
