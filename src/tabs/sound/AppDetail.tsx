import { t, useLanguage } from "../../i18n/index.ts";
import { IN_MEETING, type App } from "../../sound/state.ts";
import { act, useSound } from "../../sound/store.ts";
import { percent } from "../../sound/text.ts";
import { Button } from "../../ui/Button.tsx";
import { Slider } from "./Slider.tsx";
import { Top } from "./Top.tsx";

/** One app: its volume, where it plays and what becomes of it in a meeting. */
export function AppDetail({ app, onBack }: { app: App; onBack: () => void }) {
  useLanguage();
  const outputs = useSound().devices.filter(({ input }) => !input);
  const give = (device: string | null) => act({ do: "give", app: app.id, device });
  // One it was given may be gone; until it is back, the app plays on the default one.
  const given = outputs.some(({ id }) => id === app.device) ? app.device : null;
  return (
    <>
      <Top title={app.name} onBack={onBack} />
      <dl className="card detail">
        <dt>{t("sound.app.volume")}</dt>
        <dd className="loudness">
          <Slider label={t("sound.level", { name: app.name })} level={app.volume} onTurn={(volume) => act({ do: "turn-app", app: app.id, volume })} />
          <span className="value">{app.muted ? t("sound.off") : percent(app.volume)}</span>
        </dd>
        <dt>{t("sound.app.output")}</dt>
        <dd>
          <Button aria-pressed={given === null} onClick={() => give(null)}>
            {t("sound.app.default")}
          </Button>
          {outputs.map(({ id, name }) => (
            <Button key={id} aria-pressed={given === id} onClick={() => give(id)}>
              <span>{name}</span>
            </Button>
          ))}
        </dd>
        {/* What talks in a meeting is not lowered in it, so there is something else to choose. */}
        <dt>{t(app.listening ? "sound.app.microphone" : "sound.app.meeting")}</dt>
        <dd>
          {app.listening
            ? [false, true].map((on) => (
                <Button key={String(on)} aria-pressed={app.noMeeting === on} onClick={() => act({ do: "no-meeting", app: app.id, on })}>
                  {t(on ? "sound.app.noMeeting" : "sound.app.isMeeting")}
                </Button>
              ))
            : IN_MEETING.map((becomes) => (
                <Button key={becomes} aria-pressed={app.inMeeting === becomes} onClick={() => act({ do: "in-meeting", app: app.id, becomes })}>
                  {t(`sound.app.becomes.${becomes}`)}
                </Button>
              ))}
        </dd>
      </dl>
    </>
  );
}
