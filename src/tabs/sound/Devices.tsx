import { t, useLanguage } from "../../i18n/index.ts";
import { act, useSound } from "../../sound/store.ts";
import { ICON_OF_DEVICE, linkText, percent } from "../../sound/text.ts";
import { Button } from "../../ui/Button.tsx";
import { ListRow } from "../../ui/ListRow.tsx";
import { Top } from "./Top.tsx";

/** Where sound goes to, or the microphones. */
export function Devices({ input, onTry, onBack }: { input: boolean; onTry: () => void; onBack: () => void }) {
  useLanguage();
  const devices = useSound().devices.filter((device) => device.input === input);
  const side = input ? "input" : "output";
  return (
    <>
      <Top title={t(`sound.${side}.title`)} onBack={onBack}>
        {input && devices.length > 0 && (
          <Button icon="microphone-line" onClick={onTry}>
            {t("sound.test.title")}
          </Button>
        )}
      </Top>
      <ul className="choice">
        {devices.map((device) => (
          <ListRow
            key={device.id}
            id={device.id}
            icon={ICON_OF_DEVICE[device.kind]}
            tone={device.current ? "info" : "neutral"}
            title={device.name}
            tag={device.current ? t("sound.current") : undefined}
            detail={linkText(device)}
          >
            <span className="meta">{device.muted ? t("sound.off") : percent(device.volume)}</span>
            {!device.current && (
              <Button primary icon={input ? "microphone-line" : "sound"} onClick={() => act({ do: "use", device: device.id })}>
                {t("sound.use")}
              </Button>
            )}
          </ListRow>
        ))}
      </ul>
      <p className="note">{t(`sound.${side}.note`)}</p>
    </>
  );
}
