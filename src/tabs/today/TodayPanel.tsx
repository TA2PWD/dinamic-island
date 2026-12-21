import { useNow } from "../../island/useNow.ts";
import "./today.css";

const clock = new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit" });
const date = new Intl.DateTimeFormat("tr-TR", { weekday: "long", day: "numeric", month: "long" });

export function TodayPanel() {
  const now = useNow();
  return (
    <div className="today">
      <time dateTime={now.toISOString()}>{clock.format(now)}</time>
      <p>{date.format(now)}</p>
    </div>
  );
}
