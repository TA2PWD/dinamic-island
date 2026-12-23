import { useLanguage } from "../../i18n/index.ts";
import { clockDate, clockPieces, clockTime } from "../../island/clock.ts";
import { useNow } from "../../island/useNow.ts";
import { useSettings } from "../../settings.ts";

export function TodayPanel() {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const now = useNow();
  return (
    <div className="today">
      <time dateTime={now.toISOString()}>
        {hour12
          ? clockPieces(now, language).map(({ text, sign }) => (sign ? <small key="sign">{text}</small> : <span key="time">{text}</span>))
          : clockTime(now, language, false)}
      </time>
      <p>{clockDate(now, language)}</p>
    </div>
  );
}
