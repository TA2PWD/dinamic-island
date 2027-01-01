import { useEffect, useEffectEvent, useRef, useState, type MouseEvent } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import { copiedText, usePartOfChoices } from "../../tools/store.ts";
import { FACE } from "../../assets/theme/island.ts";
import { IconButton } from "../../ui/Button.tsx";
import { Icon, type IconName } from "../../ui/Icon.tsx";
import { Quiet, useQuiet } from "../../ui/quiet.ts";
import { useComes } from "../../ui/useComes.ts";
import { useJustShown } from "../../ui/useJustShown.ts";
import { Generate } from "./Generate.tsx";
import { Input } from "./Input.tsx";
import { JsonView } from "./JsonView.tsx";
import { QrView } from "./QrView.tsx";
import { LONGEST, typeOf, type Asked, type Type } from "./read.ts";
import { RegexView } from "./RegexView.tsx";
import { ToolSettings } from "./ToolSettings.tsx";
import { useStage, type Scene } from "./useStage.ts";
import { CodedView, JwtView, Start, TextView, TimeView } from "./views.tsx";

/** How long the text outlives the tab, if it is to be forgotten. */
const FORGET_MS = 60_000;
/** How long a remark stands in the input. */
const NOTICE_MS = 2500;

/** `opens`: what a pasted text is taken for. */
const CARDS = [
  { id: "json", icon: "json", opens: "json" },
  { id: "jwt", icon: "key", opens: "jwt" },
  { id: "time", icon: "clock", opens: "time" },
  { id: "code", icon: "convert", opens: "code" },
  { id: "regex", icon: "regex", opens: "regex" },
  { id: "generate", icon: "number", opens: null },
  { id: "qr", icon: "qr", opens: "link" },
] as const satisfies { id: string; icon: IconName; opens: Asked | null }[];

interface Work {
  screen: "tools" | "generate" | "settings";
  text: string;
  asked: Asked | null;
  /** It was asked for by its card, and so also counts for the next text. */
  byCard: boolean;
  /** Encode it, even if it can be decoded. */
  encode: boolean;
  /** Counts the texts that took the place of another at once. */
  entry: number;
  /** For patterns; `null` for the one that is ready. */
  sample: string | null;
}
const NOTHING: Work = { screen: "tools", text: "", asked: null, byCard: false, encode: false, entry: 0, sample: null };

/** The button at the end of the field: it clears what is there, or else opens the settings. */
function Corner({ clears, onClear, onSettings }: { clears: boolean; onClear: (event: MouseEvent<HTMLButtonElement>) => void; onSettings: () => void }) {
  const button = useComes<HTMLButtonElement>(FACE, useQuiet());
  // The keys keep them two buttons: a second press of the same key would open the settings.
  return clears ? (
    <IconButton key="clear" ref={button} icon="close" label={t("tools.clear")} onClick={onClear} />
  ) : (
    <IconButton key="settings" ref={button} icon="settings" label={t("tools.settings.title")} onClick={onSettings} />
  );
}

export function ToolsPanel() {
  useLanguage();
  const [work, setWork] = useState(NOTHING);
  const [notice, setNotice] = useState<string | null>(null);
  const isQuiet = useJustShown();
  const forgets = usePartOfChoices(({ forget }) => forget);
  const takes = usePartOfChoices(({ paste }) => paste);
  const forgetting = useRef(0);
  const telling = useRef(0);
  /** What was taken from the clipboard by itself, so that it is taken once. */
  const taken = useRef<string | null>(null);

  const change = (part: Partial<Work>) => setWork((before) => ({ ...before, ...part }));

  function tell(said: string) {
    clearTimeout(telling.current);
    setNotice(said);
    telling.current = setTimeout(() => setNotice(null), NOTICE_MS);
  }

  /** Another text in place of the one there. */
  function replace(text: string) {
    if (text.length > LONGEST) return tell(t("tools.tooLong"));
    setNotice(null);
    setWork((before) => ({ ...before, screen: "tools", text, asked: before.byCard ? before.asked : null, encode: false, entry: before.entry + 1 }));
  }

  async function paste() {
    const text = await copiedText();
    if (text?.trim()) replace(text);
    else tell(t("tools.nothing"));
  }

  // The effects of a tab run only while it is seen: this begins when it opens, and ends when it closes.
  const opened = useEffectEvent(() => {
    clearTimeout(forgetting.current);
    if (!takes) return;
    void copiedText(true).then((text) => {
      if (!text?.trim() || text === taken.current) return;
      taken.current = text;
      replace(text);
    });
  });
  const closed = useEffectEvent(() => {
    clearTimeout(telling.current);
    setNotice(null);
    if (forgets) forgetting.current = setTimeout(() => setWork(NOTHING), FORGET_MS);
  });
  const pasted = useEffectEvent((event: ClipboardEvent) => {
    // A text field takes it by itself.
    if (work.screen !== "tools" || (event.target as Element | null)?.closest?.("input, textarea")) return;
    const text = event.clipboardData?.getData("text/plain");
    if (text?.trim()) replace(text);
    else tell(t("tools.nothing"));
  });
  useEffect(() => {
    opened();
    const listener = (event: ClipboardEvent) => pasted(event);
    window.addEventListener("paste", listener);
    return () => {
      window.removeEventListener("paste", listener);
      closed();
    };
  }, []);

  const { screen, text, asked, encode } = work;
  const back = () => change({ screen: "tools" });
  const inTool = text.trim() !== "" || asked !== null;
  const type = typeOf(text, asked);
  const card = screen === "generate" ? "generate" : inTool ? (CARDS.find(({ opens }) => opens === (asked === "code" ? asked : type))?.id ?? (type === "url" || type === "base64" ? "code" : null)) : null;
  const scene: Scene = { id: screen, is: screen === "settings" ? "settings" : "tool", card, grows: screen === "generate" || (work.byCard && !text) };
  if (screen === "tools") {
    scene.is = inTool ? "tool" : "cards";
    if (inTool) scene.id = `${type} ${work.entry} ${encode} ${type !== "regex" && !text.trim()}`;
  }
  const stage = useStage(scene);

  if (screen !== "tools") {
    return (
      <Quiet value={isQuiet}>
        <div className="tools" ref={stage}>
          {screen === "generate" ? <Generate onBack={back} /> : <ToolSettings onBack={back} />}
        </div>
      </Quiet>
    );
  }

  const filled = text.trim() !== "";
  const sample = work.sample ?? t("tools.regex.ready");

  function view() {
    const start = { onPaste: () => void paste() };
    if (type === "regex" && asked) return <RegexView text={text} sample={sample} onSample={(sample) => change({ sample })} {...start} />;
    if (!filled) return asked === "time" ? <TimeView text="" {...start} /> : <Start asked={asked!} {...start} />;
    switch (type) {
      case "json":
        return <JsonView text={text} onFix={(text) => change({ text })} />;
      case "jwt":
        return <JwtView text={text} />;
      case "link":
        return <QrView text={text} />;
      case "time":
        return <TimeView text={text} {...start} />;
      case "base64":
      case "url":
        return <CodedView text={text} type={type} encode={encode} />;
      default:
        return <TextView text={text} onDo={(type) => change({ asked: type, byCard: false, encode: true })} />;
    }
  }

  const asking = CARDS.find(({ opens }) => opens !== null && opens === asked);
  return (
    <Quiet value={isQuiet}>
      <div className="tools" ref={stage}>
        <header>
          <Input
            text={text}
            type={type}
            placeholder={asking ? t("tools.emptyFor", { name: t(`tools.cards.${asking.id}.name`) }) : t("tools.empty")}
            notice={notice}
            onChange={(text) => {
              setNotice(null);
              // Without a text and without a card, there is nothing left to be another type.
              setWork((before) => ({ ...before, text, encode: false, asked: text || before.byCard ? before.asked : null }));
            }}
            onTooLong={() => tell(t("tools.tooLong"))}
            onPick={(type: Type) => change({ asked: type, byCard: false, encode: false })}
            onPaste={() => void paste()}
          />
          <Corner
            clears={inTool}
            onClear={({ detail, currentTarget }) => {
              setWork(NOTHING);
              // Pressed with the keyboard, which goes on with the next text.
              if (!detail) currentTarget.closest("header")?.querySelector("textarea")?.focus();
            }}
            onSettings={() => change({ screen: "settings" })}
          />
        </header>
        {inTool ? (
          view()
        ) : (
          <div className="cards">
            {CARDS.map(({ id, icon, opens }) => (
              <button key={id} type="button" className="tool" data-card={id} onClick={() => (opens ? change({ asked: opens, byCard: true }) : change({ screen: "generate" }))}>
                <Icon name={icon} />
                <strong>{t(`tools.cards.${id}.name`)}</strong>
                <small>{t(`tools.cards.${id}.detail`)}</small>
              </button>
            ))}
          </div>
        )}
      </div>
    </Quiet>
  );
}
