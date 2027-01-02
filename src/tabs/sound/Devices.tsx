import { useLayoutEffect, useRef } from "react";
import { ROWS, SOUND } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { act, useSound } from "../../sound/store.ts";
import { ICON_OF_DEVICE, linkText, percent } from "../../sound/text.ts";
import { Button } from "../../ui/Button.tsx";
import { ListRow } from "../../ui/ListRow.tsx";
import { curve, isStill } from "../../ui/motion.ts";
import { spotIn, type Spot } from "../../ui/moves.ts";
import { useQuiet } from "../../ui/quiet.ts";
import { RowList } from "../../ui/RowList.tsx";
import { Top } from "./Top.tsx";

/** The tag of the device in use glides to the next one, and the note under the list goes along with its last row. */
function useTagGlides(current: string | undefined) {
  const choice = useRef<HTMLDivElement>(null);
  const last = useRef<{ current: string | undefined; tag: Spot | null; note: number; glide: { by: Animation; left: number; top: number } | null } | null>(null);
  const isQuiet = useQuiet();

  useLayoutEffect(() => {
    const host = choice.current;
    const note = host?.querySelector<HTMLElement>(":scope > .note");
    if (!host || !note) return;
    const before = last.current;
    const tag = host.querySelector<HTMLElement>(".rows:not(.gone) .tag");
    // Where it comes to rest: its row may just be on its way in, or making room.
    const spot = tag && spotIn(host, tag);
    const list = tag?.closest(".rows");
    if (spot && list) spot.top -= list.scrollTop;
    last.current = { current, tag: spot, note: note.offsetTop, glide: before?.glide ?? null };
    if (!before || isStill() || isQuiet()) return;
    if (tag && spot && before.tag && before.current !== current) {
      const { ms, curve: name } = SOUND.tag;
      // The tag before may not have arrived yet.
      const left = 1 - (before.glide?.by.effect?.getComputedTiming().progress ?? 1);
      const from = { left: before.tag.left + (before.glide?.left ?? 0) * left - spot.left, top: before.tag.top + (before.glide?.top ?? 0) * left - spot.top };
      last.current.glide = { by: tag.animate({ translate: [`${from.left}px ${from.top}px`, "0px 0px"] }, { duration: ms, easing: curve(name) }), ...from };
    }
    if (before.note !== note.offsetTop) note.animate({ translate: [`0px ${before.note - note.offsetTop}px`, "0px 0px"] }, { duration: ROWS.ms, easing: curve(ROWS.curve) });
  });
  // What changes while the tab is hidden does not move once it shows.
  useLayoutEffect(() => () => void (last.current = null), []);
  return choice;
}

/** Where sound goes to, or the microphones. */
export function Devices({ input, onTry, onBack }: { input: boolean; onTry: () => void; onBack: () => void }) {
  useLanguage();
  const devices = useSound().devices.filter((device) => device.input === input);
  const choice = useTagGlides(devices.find(({ current }) => current)?.id);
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
      <div className="choice" ref={choice}>
        <RowList name={side}>
          {devices.map((device) => (
            <ListRow
              key={device.id}
              id={device.id}
              icon={ICON_OF_DEVICE[device.kind]}
              tone={device.current ? "info" : "neutral"}
              title={device.name}
              tag={device.current ? t("sound.current") : undefined}
              detail={linkText(device)}
              state={device.current ? "current" : undefined}
            >
              <span className="meta">{device.muted ? t("sound.off") : percent(device.volume)}</span>
              {/* It stays for the one in use, to go softly. */}
              <div className="actions" inert={device.current}>
                <Button primary icon={input ? "microphone-line" : "sound"} onClick={() => act({ do: "use", device: device.id })}>
                  {t("sound.use")}
                </Button>
              </div>
            </ListRow>
          ))}
        </RowList>
        <p className="note">{t(`sound.${side}.note`)}</p>
      </div>
    </>
  );
}
