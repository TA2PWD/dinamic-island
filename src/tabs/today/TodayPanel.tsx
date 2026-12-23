import { clockTime } from "../../island/clock.ts";
import { useNow } from "../../island/useNow.ts";

const date = new Intl.DateTimeFormat("tr-TR", { weekday: "long", day: "numeric", month: "long" });

export function TodayPanel() {
  const now = useNow();
  return (
    <div className="today">
      <time dateTime={now.toISOString()}>{clockTime(now)}</time>
      <p>{date.format(now)}</p>
    </div>
  );
}
