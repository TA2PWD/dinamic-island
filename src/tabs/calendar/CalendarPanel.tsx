import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { dayOf, entriesOf, isReachable, keyOf, movedTo, type Entry } from "../../calendar/state.ts";
import { act, showDay, useCalendars, useShownDay } from "../../calendar/store.ts";
import { askGoogle, useGoogle } from "../../google/store.ts";
import { useLanguage } from "../../i18n/index.ts";
import { useNow } from "../../island/useNow.ts";
import { Swap } from "../../ui/Swap.tsx";
import { useJustShown } from "../../ui/useJustShown.ts";
import { AccountCalendars, Accounts, RemoveAccount } from "./Accounts.tsx";
import { Carried } from "./Carried.tsx";
import { NotConnected, Setup, Waiting } from "./Connect.tsx";
import { DaySide } from "./DaySide.tsx";
import { Details } from "./Details.tsx";
import { EventForm } from "./EventForm.tsx";
import { editForm, newForm, readForm, type Form } from "./form.ts";
import { Month } from "./Month.tsx";
import { useDrag } from "./useDrag.ts";

/** What the right side shows. */
type View =
  | { kind: "day" | "accounts" | "setup" }
  | { kind: "event"; id: string }
  | { kind: "form"; form: Form }
  | { kind: "account" | "remove"; id: string };

const DAY: View = { kind: "day" };
/** How many steps in from the day each view is: a deeper one comes from the right. */
const DEPTH = { day: 0, first: 0, setup: 1, waiting: 1, event: 1, accounts: 1, form: 2, account: 2, remove: 3 } as const;
/** Opened again so soon, the tab does not ask Google again. */
const FRESH_MS = 30_000;

/** The month on the left; on the right the day, an event, the form or the accounts. */
export function CalendarPanel() {
  const language = useLanguage();
  const now = useNow();
  const calendars = useCalendars();
  const google = useGoogle();
  const shownDay = useShownDay();
  const day = shownDay ? dayOf(shownDay) : now;
  const [view, setView] = useState<View>(DAY);
  const entries = entriesOf(calendars);
  const { accounts } = google;
  const isQuiet = useJustShown();

  const read = view.kind === "form" ? readForm(view.form, now, language) : null;
  const selected = read?.day ?? day;

  // The month follows the selected day, until the arrows move it.
  const [month, setMonth] = useState(selected);
  const [followed, setFollowed] = useState(keyOf(selected));
  if (followed !== keyOf(selected)) {
    setFollowed(keyOf(selected));
    setMonth(selected);
  }
  // Another day was asked for from outside, such as the home page: it shows, unless something is being typed.
  const [wasDay, setWasDay] = useState(shownDay);
  if (wasDay !== shownDay) {
    setWasDay(shownDay);
    if (view.kind !== "form") setView(DAY);
  }
  // An account has been added: its events show.
  const [count, setCount] = useState(accounts.length);
  if (count !== accounts.length) {
    setCount(accounts.length);
    if (accounts.length > count && view.kind !== "form") setView(DAY);
  }
  const [problem, setProblem] = useState(google.problem);
  if (problem !== google.problem) {
    setProblem(google.problem);
    if (google.problem === "client" && view.kind !== "form") setView({ kind: "setup" });
  }

  const sync = useEffectEvent(() => {
    if (accounts.length && Date.now() - (calendars.synced ?? 0) > FRESH_MS) act({ do: "sync" });
  });
  useEffect(() => sync(), []);

  const back = () => setView(DAY);
  const add = (text = "") => setView({ kind: "form", form: newForm(calendars, day, text) });
  const connect = () => (google.ready ? askGoogle({ do: "add", address: null, service: "calendar" }) : setView({ kind: "setup" }));
  const select = (picked: Date) => {
    setMonth(picked);
    if (view.kind === "form") return setView({ kind: "form", form: { ...view.form, day: picked } });
    showDay(picked);
    if (view.kind === "event") back();
  };
  const drag = useDrag((entry: Entry, to: Date) => {
    const reachable = isReachable(calendars, entry.calendar);
    if (reachable) act({ do: "move", id: entry.id, when: movedTo(entry.when, to) });
    return reachable;
  });

  const entry = view.kind === "event" ? entries.find(({ id }) => id === view.id) : undefined;
  const account = view.kind === "account" || view.kind === "remove" ? accounts.find(({ id }) => id === view.id) : undefined;
  const first = !accounts.length && !calendars.started;
  // What the view was about may be gone.
  const kind = (view.kind === "event" && !entry) || ((view.kind === "account" || view.kind === "remove") && !account) ? "day" : view.kind;

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const typing = event.key.length === 1 && event.key !== " " && !event.ctrlKey && !event.altKey && !event.metaKey;
    if (!typing || kind !== "day" || first || google.waiting || (event.target as Element).closest?.("input, textarea")) return;
    event.preventDefault();
    add(event.key);
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  const before = useRef<readonly Entry[] | null>(null);

  function side() {
    if (view.kind === "form" && read)
      return (
        <EventForm
          now={now}
          form={view.form}
          read={read}
          onChange={(form) => setView({ kind: "form", form })}
          onCancel={back}
          onDone={(to) => {
            showDay(to);
            back();
          }}
        />
      );
    if (google.waiting) return <Waiting />;
    if (kind === "event" && entry)
      return <Details entry={entry} onBack={back} onEdit={() => setView({ kind: "form", form: editForm(entry) })} />;
    if (kind === "accounts")
      return <Accounts now={now} onBack={back} onOpen={(id) => setView({ kind: "account", id })} onAdd={connect} />;
    if (kind === "account" && account)
      return (
        <AccountCalendars
          now={now}
          account={account}
          onBack={() => setView({ kind: "accounts" })}
          onRemove={() => setView({ kind: "remove", id: account.id })}
        />
      );
    if (kind === "remove" && account)
      return (
        <RemoveAccount
          account={account}
          onCancel={() => setView({ kind: "account", id: account.id })}
          onDone={() => setView({ kind: "accounts" })}
        />
      );
    if (first) return <NotConnected onConnect={connect} />;
    return (
      <DaySide
        now={now}
        day={day}
        entries={entries}
        before={before.current}
        drag={drag}
        onOpen={({ id }) => setView({ kind: "event", id })}
        onAdd={() => add()}
        onAccounts={() => setView({ kind: "accounts" })}
        isQuiet={isQuiet}
      />
    );
  }

  const shown = google.waiting && kind !== "form" ? "waiting" : kind === "day" && first ? "first" : kind;
  const setup = shown === "setup";
  // An event's own screen and the form change events: the day begins with how it was, and then shows the change.
  useLayoutEffect(() => {
    if (shown === "day") before.current = entries;
    else if (shown !== "event" && shown !== "form") before.current = null;
  });
  return (
    <Swap id={setup ? "setup" : "month"} place={setup ? 1 : 0} className="calendar-tab" isQuiet={isQuiet}>
      {setup ? (
        <div className="calendar">
          <Setup onBack={() => setView(first ? DAY : { kind: "accounts" })} />
        </div>
      ) : (
        <div className="calendar">
          <Month
            now={now}
            shown={month}
            selected={selected}
            entries={entries}
            target={drag.drag && !drag.drag.end ? drag.drag.day : null}
            onShow={setMonth}
            onSelect={select}
            isQuiet={isQuiet}
          />
          <Swap id={shown} place={DEPTH[shown]} isQuiet={isQuiet}>
            {side()}
          </Swap>
          {drag.drag && <Carried key={drag.drag.entry.id} drag={drag.drag} onOver={drag.stop} />}
        </div>
      )}
    </Swap>
  );
}
