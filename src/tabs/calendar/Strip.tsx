import { CALENDAR } from "../../assets/theme/island.ts";
import { act, useCalendars } from "../../calendar/store.ts";
import { accountName } from "../../calendar/text.ts";
import { serves } from "../../google/state.ts";
import { askGoogle, useGoogle } from "../../google/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useComes } from "../../ui/useComes.ts";

export interface Message {
  /** Another one takes its place. */
  key: string;
  warns: boolean;
  text: string;
  button: string;
  onClick: () => void;
}

/** What needs an answer: one at a time. */
export function useMessage(): Message | null {
  useLanguage();
  const { deleted, problem } = useCalendars();
  const lost = useGoogle().accounts.find((account) => !serves(account, "calendar"));
  if (deleted)
    return {
      key: `deleted ${deleted.id}`,
      warns: false,
      text: t("calendar.deleted", { title: deleted.title || t("calendar.untitled") }),
      button: t("calendar.undo"),
      onClick: () => act({ do: "undo" }),
    };
  if (lost)
    return {
      key: `lost ${lost.id}`,
      warns: true,
      text: t("calendar.lost", { account: accountName(lost) }),
      button: t("calendar.reconnect"),
      onClick: () => askGoogle({ do: "add", address: lost.address, service: "calendar" }),
    };
  if (!problem) return null;
  const off = problem === "turned-off";
  return {
    key: problem,
    warns: true,
    text: t(off ? "calendar.turnedOff" : "calendar.notSynced"),
    button: t(off ? "calendar.openPage" : "calendar.retry"),
    onClick: () => (off ? askGoogle({ do: "open-page", page: "api" }) : act({ do: "sync" })),
  };
}

/** The row at the bottom of the day. It rises from below and sinks again. */
export function Strip({ message, isQuiet }: { message: Message | null; isQuiet: () => boolean }) {
  const ref = useComes<HTMLDivElement>(CALENDAR.strip, isQuiet);
  if (!message) return null;
  return (
    <div key={message.key} ref={ref} className="strip" data-tone={message.warns ? "warning" : undefined}>
      <span>{message.text}</span>
      <button type="button" onClick={message.onClick}>
        {message.button}
      </button>
    </div>
  );
}
