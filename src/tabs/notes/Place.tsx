import { useState } from "react";
import { NOTES } from "../../assets/theme/island.ts";
import { accountName, syncedText } from "../../calendar/text.ts";
import { letterOf, serves, type Account } from "../../google/state.ts";
import { askGoogle, useGoogle } from "../../google/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useNow } from "../../island/useNow.ts";
import { act, useNotes } from "../../notes/store.ts";
import { useOpenTab } from "../open.ts";
import { Button } from "../../ui/Button.tsx";
import { Ground } from "../../ui/Ground.tsx";
import { Icon, type IconName } from "../../ui/Icon.tsx";
import { Swap } from "../../ui/Swap.tsx";
import { SwitchRow } from "../../ui/Switch.tsx";
import { ScreenHead } from "./parts.tsx";

/** `Storage Option` in Figma. */
function Option({ sign, name, detail, on, onClick }: { sign: string | IconName; name: string; detail: string; on?: boolean; onClick: () => void }) {
  return (
    <button type="button" role={on === undefined ? undefined : "radio"} className="option" aria-checked={on} onClick={onClick}>
      <span className="letter">{sign.length > 1 ? <Icon name={sign as IconName} /> : sign}</span>
      <span>
        <strong>{name}</strong>
        <small>{detail}</small>
      </span>
      {on !== undefined && <i aria-hidden />}
    </button>
  );
}

function Used() {
  useLanguage();
  return (
    <>
      {(["calendar", "drive"] as const).map((what) => (
        <div className="used" key={what}>
          <span data-tone="note">
            <Icon name={what === "calendar" ? "calendar" : "folder"} />
          </span>
          <span>
            <strong>{t(`notes.place.${what}`)}</strong>
            <small>{t(`notes.place.${what}Detail`)}</small>
          </span>
        </div>
      ))}
    </>
  );
}

/** Where the notes live: a Google account, or only this computer. */
export function Place({ onBack }: { onBack: () => void }) {
  useLanguage();
  const now = useNow();
  const openTab = useOpenTab();
  const { notes, home, moving, problem } = useNotes();
  const google = useGoogle();
  const here = home?.account ?? null;
  /** `undefined`: nothing else was picked yet. */
  const [picked, setPicked] = useState<string | null | undefined>(undefined);
  // It has become the home.
  const [last, setLast] = useState(here);
  if (last !== here) {
    setLast(here);
    setPicked(undefined);
  }
  const { accounts } = google;
  const shown = picked === undefined ? (here ?? accounts[0]?.id ?? null) : picked;
  const account: Account | undefined = accounts.find(({ id }) => id === shown);
  const other = shown !== here;
  const live = () => act({ do: "live", account: shown });
  const files = notes.reduce((sum, note) => sum + note.files.length, 0);
  const count = { notes: notes.length, files };

  // What is wrong with the account that is shown. Connecting again makes no room in Drive.
  const lost = home && !other && !moving && !google.waiting && problem !== "service" ? problem : null;
  const helps = lost !== null && lost !== "full";

  let first: "firstWork" | "ready" | "privacy" = "privacy";
  if (account?.work) first = "firstWork";
  else if (account && serves(account, "notes")) first = "ready";

  let side;
  if (google.waiting) {
    side = (
      <>
        <strong>{t("google.waiting")}</strong>
        <p>{t("google.waitingDetail")}</p>
        <div className="buttons">
          <Button
            onClick={() => {
              askGoogle({ do: "cancel" });
              act({ do: "stay" });
            }}
          >
            {t("google.cancel")}
          </Button>
        </div>
      </>
    );
  } else if (moving) {
    side = (
      <>
        <strong>{t("notes.place.moving")}</strong>
        {problem && <p>{t(`notes.problem.${problem}`)}</p>}
        <div className="buttons">
          <Button onClick={() => act({ do: "live", account: here })}>{t("notes.place.cancel")}</Button>
        </div>
      </>
    );
  } else if (other && home) {
    let question = t("notes.place.moveHere", count);
    if (account) question = account.work ? t("notes.place.moveWork", count) : t("notes.place.movePersonal", { ...count, address: account.address });
    side = (
      <>
        <strong>{t("notes.place.moveTitle")}</strong>
        <p>{question}</p>
        {google.problem && <p data-tone="error">{t(`google.problem.${google.problem}`)}</p>}
        <div className="buttons">
          <Button onClick={() => setPicked(undefined)}>{t("notes.place.cancel")}</Button>
          <Button primary onClick={live}>
            {t("notes.place.move")}
          </Button>
        </div>
      </>
    );
  } else if (!account) {
    side = (
      <>
        <strong>{t("notes.place.here")}</strong>
        <p>{t("notes.place.hereDetail")}</p>
      </>
    );
  } else {
    side = (
      <>
        <Used />
        <Swap id={lost ?? (home ? "switch" : "first")} place={lost ? 1 : 0} className="below">
          <div>
            {lost ? (
              <p className="foot" data-tone="warning">
                {t(`notes.problem.${lost}`)}
              </p>
            ) : home ? (
              <SwitchRow label={t("notes.place.inCalendar")} on={home.in_calendar} onChange={(on) => act({ do: "in-calendar", on })} />
            ) : (
              <p className="foot" data-tone={google.problem ? "error" : undefined}>
                {google.problem ? t(`google.problem.${google.problem}`) : t(`notes.place.${first}`)}
              </p>
            )}
          </div>
        </Swap>
      </>
    );
  }

  let state = "";
  if (problem === "service") state = t("notes.problem.service");
  else if (home && !problem) state = home.synced === null ? t("notes.place.syncing") : syncedText(home.synced, now.getTime());
  return (
    <div className="screen">
      <ScreenHead title={t(home ? "notes.place.title" : "notes.place.where")} onBack={onBack}>
        {!home && account && !google.waiting && (
          <Button primary onClick={live}>
            {t("notes.place.connect")}
          </Button>
        )}
        {helps && account && (
          <Button
            primary
            data-comes
            onClick={() => (lost === "turned-off" ? askGoogle({ do: "open-page", page: "drive" }) : askGoogle({ do: "add", address: account.address, service: "notes" }))}
          >
            {t(lost === "turned-off" ? "notes.place.openDrive" : "notes.place.reconnect")}
          </Button>
        )}
        {home && state && <small>{state}</small>}
      </ScreenHead>
      <div className="place">
        <div className="options" role="radiogroup" aria-label={t("notes.place.title")}>
          <Ground timing={NOTES.ground} />
          {accounts.map((one) => (
            <Option key={one.id} sign={letterOf(one)} name={accountName(one)} detail={one.address} on={one.id === shown} onClick={() => setPicked(one.id)} />
          ))}
          <Option sign="computer" name={t("notes.place.computer")} detail={t("notes.place.computerDetail")} on={shown === null} onClick={() => setPicked(null)} />
          <Option
            sign="plus"
            name={t("notes.place.add")}
            detail={t("notes.place.addDetail")}
            // The steps to a Google project are in the Calendar tab.
            onClick={() => (google.ready ? askGoogle({ do: "add", address: null, service: "notes" }) : openTab("calendar"))}
          />
        </div>
        {/* Slides the way the choice moved in the list. */}
        <Swap id={`${google.waiting} ${moving} ${shown}`} place={account ? accounts.indexOf(account) : accounts.length}>
          <section className="side">{side}</section>
        </Swap>
      </div>
    </div>
  );
}
