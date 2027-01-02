import { useEffect, useRef, useState } from "react";
import { WORDS } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { currentOf, flowed, heightOf, verdictOf } from "../../sound/state.ts";
import { act, followLevel, useSound } from "../../sound/store.ts";
import { Button } from "../../ui/Button.tsx";
import { isStill } from "../../ui/motion.ts";
import { useQuiet } from "../../ui/quiet.ts";
import { Swap } from "../../ui/Swap.tsx";
import { Missing } from "./Missing.tsx";
import { Top } from "./Top.tsx";

const BARS = 36;
/** What the verdict goes by: the levels of the last three seconds. */
const HEARD = 60;

/** The microphone is listened to while this is on the screen, and only its level is measured. */
export function MicTest({ onBack }: { onBack: () => void }) {
  useLanguage();
  const sound = useSound();
  const isQuiet = useQuiet();
  const bars = useRef<HTMLDivElement>(null);
  const [verdict, setVerdict] = useState<ReturnType<typeof verdictOf>>("none");

  useEffect(() => {
    act({ do: "try", on: true });
    return () => act({ do: "try", on: false });
  }, []);
  // The bars are moved past React: a level comes twenty times a second, and between two of them they flow on to the left.
  useEffect(() => {
    let levels: number[] = [];
    /** How many levels came, how far the wave has flowed, and the last level that is drawn. */
    let [heard, at, drawn] = [0, 0, -1];
    let [frame, last] = [0, 0];
    const draw = () => {
      const whole = Math.floor(at);
      if (whole !== drawn) {
        [...(bars.current?.children ?? [])].forEach((bar, place) => {
          const level = levels[levels.length - 1 - (heard - (whole - BARS + 1 + place))];
          (bar as HTMLElement).style.setProperty("--sound-level", String(heightOf(level ?? 0)));
        });
        drawn = whole;
      }
      bars.current?.style.setProperty("--flowed", String(at - whole));
    };
    const step = (time: number) => {
      at = flowed(at, heard, time - last);
      last = time;
      draw();
      // Nothing comes any more: it stands still.
      frame = at < heard ? requestAnimationFrame(step) : 0;
    };
    const stop = followLevel((level) => {
      levels = [...levels, level].slice(-HEARD);
      heard += 1;
      // The bar that comes in at the right may be this one.
      drawn = -1;
      setVerdict(verdictOf(levels));
      if (isStill()) {
        at = heard;
        draw();
      } else if (!frame) {
        last = performance.now();
        frame = requestAnimationFrame(step);
      }
    });
    return () => {
      stop();
      cancelAnimationFrame(frame);
    };
  }, []);

  const { trying, micOff } = sound;
  const isRefused = trying === "forbidden" || trying === "failed";
  const isForbidden = trying === "forbidden";
  // It stays one screen for the tab: coming anew, it would listen anew.
  return (
    <Swap id={isRefused ? trying : "test"} place={0} timing={WORDS} step={WORDS.step} isQuiet={isQuiet} className="sound-tab">
      <div className="sounds">
        {isRefused ? (
          <Missing icon="microphone-off" title={t(isForbidden ? "sound.missing.forbidden" : "sound.missing.failed")} detail={t(isForbidden ? "sound.missing.forbiddenDetail" : "sound.missing.failedDetail")}>
            <Button icon="close" onClick={onBack}>
              {t("sound.missing.cancel")}
            </Button>
            <Button primary icon="open" onClick={() => act({ do: isForbidden ? "open-privacy" : "open-sound" })}>
              {t("sound.missing.open")}
            </Button>
          </Missing>
        ) : (
          <>
            <Top title={t("sound.test.title")} onBack={onBack}>
              <Button primary icon="end" onClick={onBack}>
                {t("sound.test.stop")}
              </Button>
            </Top>
            <div className="card test">
              <div className="levels" aria-hidden>
                <div ref={bars}>
                  {/* One more: it comes in at the right while the first goes out at the left. */}
                  {Array.from({ length: BARS + 1 }, (_, at) => (
                    <i key={at} />
                  ))}
                </div>
              </div>
              <div role="status">
                <Swap id={micOff ? "off" : verdict} place={0} timing={WORDS} step={WORDS.step} isQuiet={isQuiet}>
                  <strong>{t(`sound.test.${micOff ? "off" : verdict}`)}</strong>
                </Swap>
              </div>
              <small>{t("sound.test.detail", { name: currentOf(sound, true)?.name ?? t("sound.input.title") })}</small>
            </div>
          </>
        )}
      </div>
    </Swap>
  );
}
