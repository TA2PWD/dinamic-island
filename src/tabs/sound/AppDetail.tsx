import { SOUND, WORDS } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { IN_MEETING, type App } from "../../sound/state.ts";
import { act, useSound } from "../../sound/store.ts";
import { Button } from "../../ui/Button.tsx";
import { Ground } from "../../ui/Ground.tsx";
import { useQuiet } from "../../ui/quiet.ts";
import { Swap } from "../../ui/Swap.tsx";
import { Slider } from "./Slider.tsx";
import { Top } from "./Top.tsx";
import { useHand } from "./turn.ts";
import { Volume } from "./Volume.tsx";

/** One app: its volume, where it plays and what becomes of it in a meeting. */
export function AppDetail({ app, onBack }: { app: App; onBack: () => void }) {
  useLanguage();
  const [turn, isByHand] = useHand((volume) => act({ do: "turn-app", app: app.id, volume }));
  const isQuiet = useQuiet();
  const gives = { place: 0, timing: WORDS, step: WORDS.step, isQuiet };
  const outputs = useSound().devices.filter(({ input }) => !input);
  const give = (device: string | null) => act({ do: "give", app: app.id, device });
  // One it was given may be gone; until it is back, the app plays on the default one.
  const given = outputs.some(({ id }) => id === app.device) ? app.device : null;
  return (
    <>
      <Top title={app.name} onBack={onBack} />
      <dl className="card detail">
        <dt>{t("sound.app.volume")}</dt>
        <dd className="loudness" data-off={app.muted || undefined}>
          <Slider label={t("sound.level", { name: app.name })} level={app.volume} onTurn={turn} />
          <Swap id={String(app.muted)} {...gives} className="value">
            <span>{app.muted ? <span>{t("sound.off")}</span> : <Volume level={app.volume} isByHand={isByHand} />}</span>
          </Swap>
        </dd>
        <dt>{t("sound.app.output")}</dt>
        <dd>
          <div className="choices">
            <Ground timing={SOUND.ground} />
            <Button aria-pressed={given === null} onClick={() => give(null)}>
              {t("sound.app.default")}
            </Button>
            {outputs.map(({ id, name }) => (
              <Button key={id} aria-pressed={given === id} onClick={() => give(id)}>
                <span>{name}</span>
              </Button>
            ))}
          </div>
        </dd>
        {/* What talks in a meeting is not lowered in it, so there is something else to choose. */}
        <dt>
          <Swap id={String(app.listening)} {...gives}>
            <span>
              <span>{t(app.listening ? "sound.app.microphone" : "sound.app.meeting")}</span>
            </span>
          </Swap>
        </dt>
        <dd>
          <Swap id={String(app.listening)} {...gives}>
            <div className="choices">
              <Ground timing={SOUND.ground} />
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
            </div>
          </Swap>
        </dd>
      </dl>
    </>
  );
}
