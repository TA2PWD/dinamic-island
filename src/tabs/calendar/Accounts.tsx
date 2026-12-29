import { COMPUTER } from "../../calendar/state.ts";
import { act, useCalendars } from "../../calendar/store.ts";
import { accountName, calendarName, syncedText } from "../../calendar/text.ts";
import { serves, type Account } from "../../google/state.ts";
import { askGoogle, useGoogle } from "../../google/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useNotes } from "../../notes/store.ts";
import { Button } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { CardHead, Colour, Letter, Say, Toggle } from "./parts.tsx";

function Synced({ now }: { now: Date }) {
  useLanguage();
  const { problem } = useGoogle();
  const { synced } = useCalendars();
  if (problem) return <small data-tone="error">{t(`google.problem.${problem}`)}</small>;
  return synced === null ? null : <small>{syncedText(synced, now.getTime())}</small>;
}

interface AccountsProps {
  now: Date;
  onBack: () => void;
  onOpen: (account: string) => void;
  onAdd: () => void;
}

/** The accounts whose events show, this computer among them. */
export function Accounts({ now, onBack, onOpen, onAdd }: AccountsProps) {
  useLanguage();
  const { hidden } = useCalendars();
  const { accounts } = useGoogle();
  const toggle = (account: string, name: string) => (
    <Toggle on={!hidden.includes(account)} label={t("calendar.accounts.show", { name })} onChange={(on) => act({ do: "hide", account, hidden: !on })} />
  );
  return (
    <section className="card accounts">
      <CardHead title={t("calendar.accounts.title")} onBack={onBack}>
        <Synced now={now} />
      </CardHead>
      <ul>
        {accounts.map((account) => (
          <li key={account.id}>
            <Letter account={account} />
            <span className="words">
              <strong>{accountName(account)}</strong>
              <span>{serves(account, "calendar") ? account.address : t("calendar.accounts.lost")}</span>
            </span>
            <button type="button" className="press" aria-label={account.address} onClick={() => onOpen(account.id)} />
            {toggle(account.id, account.address)}
            <span className="forward" aria-hidden>
              <Icon name="back" />
            </span>
          </li>
        ))}
        <li>
          <span className="letter">
            <Icon name="computer" />
          </span>
          <span className="words">
            <strong>{t("calendar.computer")}</strong>
            <span>{t("calendar.computerDetail")}</span>
          </span>
          {toggle(COMPUTER, t("calendar.computer"))}
          <span className="forward" aria-hidden />
        </li>
        <li>
          <span className="letter">
            <Icon name="plus" />
          </span>
          <span className="words">
            <strong>{t("calendar.accounts.add")}</strong>
            <span>{t("calendar.accounts.addDetail")}</span>
          </span>
          <button type="button" className="press" aria-label={t("calendar.accounts.add")} onClick={onAdd} />
        </li>
      </ul>
    </section>
  );
}

interface AccountProps {
  now: Date;
  account: Account;
  onBack: () => void;
  onRemove: () => void;
}

/** One account's calendars, each with its switch. */
export function AccountCalendars({ now, account, onBack, onRemove }: AccountProps) {
  useLanguage();
  const { accounts } = useGoogle();
  const calendars = useCalendars().calendars.filter((calendar) => calendar.account === account.id);
  return (
    <section className="card accounts">
      <CardHead title={t("calendar.calendars.title")} onBack={onBack}>
        <Synced now={now} />
      </CardHead>
      <div className="whose">
        <Letter account={account} />
        <span className="words">
          <strong>{accountName(account)}</strong>
          <span>{account.address}</span>
        </span>
        <button type="button" className="quiet" data-tone="error" onClick={onRemove}>
          {t("calendar.calendars.remove")}
        </button>
      </div>
      <ul className="calendars">
        {calendars.map((calendar) => {
          const name = calendarName(calendar, accounts);
          return (
            <li key={calendar.id} data-off={!calendar.on || undefined}>
              <Colour colour={calendar.colour} />
              <span>{name}</span>
              <Toggle on={calendar.on} label={name} onChange={(on) => act({ do: "turn", calendar: calendar.id, on })} />
            </li>
          );
        })}
        {!calendars.length && <li>{t("calendar.calendars.none")}</li>}
      </ul>
    </section>
  );
}

/** Asks before an account is taken away. */
export function RemoveAccount({ account, onCancel, onDone }: { account: Account; onCancel: () => void; onDone: () => void }) {
  useLanguage();
  const hasNotes = useNotes().home?.account === account.id;
  return (
    <section className="card">
      <Say title={t("calendar.remove.title", { account: accountName(account) })} detail={t(hasNotes ? "calendar.remove.detailNotes" : "calendar.remove.detail")}>
        <span className="buttons">
          <Button onClick={onCancel}>{t("calendar.remove.cancel")}</Button>
          <Button
            data-tone="error"
            onClick={() => {
              askGoogle({ do: "remove", id: account.id });
              onDone();
            }}
          >
            {t("calendar.remove.go")}
          </Button>
        </span>
      </Say>
    </section>
  );
}
