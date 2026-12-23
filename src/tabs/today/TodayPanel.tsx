import { useLanguage } from "../../i18n/index.ts";
import { clockDate, clockTime } from "../../island/clock.ts";
import { useNow } from "../../island/useNow.ts";
import { useSettings } from "../../settings.ts";

export function TodayPanel() {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const now = useNow();
  return (
    <div className="today">
      <time dateTime={now.toISOString()}>{clockTime(now, language, hour12)}</time>
      <p>{clockDate(now, language)}</p>
    </div>
  );
}
