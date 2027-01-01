import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CLIPBOARD, SWAP } from "../../assets/theme/island.ts";
import { codesOf, endingOf, folderOf, siteOf, sizeText, type Copy } from "../../clipboard/state.ts";
import { act, textIn, usePages } from "../../clipboard/store.ts";
import { age } from "../../events/describe.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { noteOfText } from "../../notes/state.ts";
import { saveNote } from "../../notes/store.ts";
import { pasteText, type Outcome } from "../../paste.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { curve, isStill } from "../../ui/motion.ts";
import { Swap } from "../../ui/Swap.tsx";
import { useOpenTab } from "../open.ts";
import { Picture, colourStyle } from "./parts.tsx";

function File({ copy: { id, paths, bytes, text }, missing }: { copy: Copy; missing: boolean }) {
  const language = useLanguage();
  const pages = usePages(id);
  const ending = paths.length === 1 ? endingOf(paths[0]) : null;
  const details = [bytes !== null && sizeText(bytes, language), pages && t("clipboard.pages", { count: pages })];
  return (
    <div className="file">
      <span className="tile">{ending ?? <Icon name="file" />}</span>
      <div>
        <strong>{text}</strong>
        {missing ? <small data-tone="warning">{t("clipboard.gone")}</small> : <small>{details.filter(Boolean).join(", ")}</small>}
        <small>{folderOf(paths[0] ?? "")}</small>
      </div>
    </div>
  );
}

function Colour({ colour }: { colour: [number, number, number] }) {
  useLanguage();
  const codes = codesOf(colour);
  /** The code that was copied just now. */
  const [copied, setCopied] = useState<string | null>(null);
  useEffect(() => {
    if (copied === null) return;
    const timer = setTimeout(() => setCopied(null), CLIPBOARD.copiedMs);
    return () => clearTimeout(timer);
  }, [copied]);
  return (
    <div className="codes" style={colourStyle(colour)}>
      <i />
      <dl>
        {Object.entries(codes).map(([name, { shown, written }]) => (
          <div key={name}>
            <dt>{name.toUpperCase()}</dt>
            <dd>{shown}</dd>
            <button
              type="button"
              className="plain"
              title={t("clipboard.copyCode", { code: written })}
              aria-label={t("clipboard.copyCode", { code: written })}
              data-copied={copied === name || undefined}
              onClick={() => {
                act({ do: "copy", text: written });
                setCopied(name);
              }}
            >
              <Icon name="copy" />
              <Icon name="check" />
            </button>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** The name of a pinned copy. Kept when the field is left, also by closing the island. */
function Name({ id, name }: { id: number; name: string }) {
  useLanguage();
  const [text, setText] = useState(name);
  const latest = useRef({ text, name });
  useEffect(() => {
    latest.current = { text, name };
  });
  const keep = () => {
    const { text, name } = latest.current;
    if (text.trim() !== name) act({ do: "name", id, name: text });
  };
  useEffect(() => keep, []);
  return (
    <input
      className="name"
      type="text"
      spellCheck={false}
      maxLength={60}
      placeholder={t("clipboard.name")}
      aria-label={t("clipboard.name")}
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={keep}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
      }}
    />
  );
}

interface Props {
  copy: Copy;
  missing: boolean;
  side: "start" | "end";
  onOver: (over: boolean) => void;
  onPastePlain: () => void;
  onPasted: (outcome: Outcome) => void;
  /** Gets the picture as it is seen. */
  onReadImage: (picture: HTMLElement | null) => void;
  onDelete: () => void;
}

/** The field for a name opens when its copy is pinned, and pushes what is under it down; it goes when the pin does. */
function useNameField(pinned: boolean) {
  const inside = useRef<HTMLDivElement>(null);
  const last = useRef<{ pinned: boolean; field: HTMLElement | null } | null>(null);
  useLayoutEffect(() => {
    const element = inside.current;
    const field = element?.querySelector<HTMLElement>(":scope > .name") ?? null;
    const before = last.current;
    last.current = { pinned, field };
    if (!element || !before || before.pinned === pinned || isStill()) return;
    const { ms, outMs } = CLIPBOARD.name;
    const way = { duration: ms, easing: curve("--motion-clipboard-curve") };
    const gap = getComputedStyle(element).rowGap;
    if (field) {
      field.animate({ height: ["0px", `${field.offsetHeight}px`], marginBottom: [`-${gap}`, "0px"] }, way);
      field.animate({ opacity: [0, 1] }, { duration: SWAP.outMs, easing: "ease-out" });
    } else if (before.field) {
      const copy = before.field.cloneNode() as HTMLInputElement;
      copy.inert = true;
      copy.value = (before.field as HTMLInputElement).value;
      element.append(copy);
      const leaving = copy.animate({ opacity: [1, 0] }, { duration: outMs, easing: "ease-out", fill: "forwards" });
      leaving.onfinish = leaving.oncancel = () => copy.remove();
      element.querySelector(":scope > :not(footer, .name)")?.animate({ translate: [`0px calc(${copy.offsetHeight}px + ${gap})`, "0px 0px"] }, way);
    }
  }, [pinned]);
  return inside;
}

/** What is in the preview of one copy. */
function Inside({ copy, missing, onPastePlain, onPasted, onReadImage, onDelete }: Omit<Props, "side" | "onOver">) {
  useLanguage();
  const { id, kind, text, title, app, at, pinned, name, colour } = copy;
  const inside = useNameField(pinned);
  // Not renewed while it is open.
  const [now] = useState(Date.now);
  const minutes = now - at >= 60_000;
  const when = minutes ? t("clipboard.ago", { age: age(now - at) }) : t("clipboard.justNow");
  const openTab = useOpenTab();
  const makeNote = async () => {
    const whole = await textIn(id);
    const note = kind === "link" && title ? { title, text: whole } : noteOfText(whole);
    const made = await saveNote({ ...note, id: null, tag: null, tag_name: null, at: null, repeat: null, files: [] });
    if (made !== null) openTab("notes");
  };
  const pictureFile = kind === "image" && copy.paths.length > 0;
  const body = {
    text: <p className="whole">{text}</p>,
    link: (
      <div className="link">
        <strong>{title ?? siteOf(text)}</strong>
        <span>{text}</span>
        <small>{[app?.name, when].filter(Boolean).join(", ")}</small>
      </div>
    ),
    image: <Picture id={id} />,
    colour: colour && <Colour colour={colour} />,
    file: <File copy={copy} missing={missing} />,
  };
  const button = {
    text: (
      <Button icon="plain" onClick={onPastePlain}>
        {t("clipboard.pastePlain")}
      </Button>
    ),
    link: (
      <Button icon="open" onClick={() => act({ do: "open-link", id })}>
        {t("clipboard.openLink")}
      </Button>
    ),
    image: (
      <Button icon="to-text" disabled={missing} onClick={() => onReadImage(inside.current?.querySelector(".picture") ?? null)}>
        {t("clipboard.toText")}
      </Button>
    ),
    colour: colour && (
      <Button icon="drop" onClick={() => void pasteText(codesOf(colour).rgb.written).then(onPasted)}>
        {t("clipboard.pasteRgb")}
      </Button>
    ),
    file: (
      <Button icon="open" disabled={missing} onClick={() => act({ do: "show-in-folder", id })}>
        {t("clipboard.showInFolder")}
      </Button>
    ),
  };
  return (
    <div className="inside" ref={inside}>
      {pinned && <Name id={id} name={name} />}
      {body[kind]}
      <footer>
        {button[kind]}
        <IconButton
          icon="pin"
          label={t(pinned ? "clipboard.unpin" : "clipboard.pin")}
          aria-pressed={pinned}
          onClick={({ currentTarget }) => {
            act({ do: "pin", id, pinned: !pinned });
            const { pop, popMs } = CLIPBOARD.name;
            if (!pinned && !isStill()) currentTarget.animate({ scale: [pop, "1"] }, { duration: popMs, easing: curve("--motion-spring") });
          }}
        />
        {pictureFile && <IconButton icon="open" label={t("clipboard.showInFolder")} disabled={missing} onClick={() => act({ do: "show-in-folder", id })} />}
        {(kind === "text" || kind === "link") && (
          <IconButton icon="text" label={t("clipboard.makeNote")} onClick={() => void makeNote().catch(console.error)} />
        )}
        <IconButton icon="bin" label={t("clipboard.delete")} onClick={onDelete} />
      </footer>
    </div>
  );
}

/** Stays while the pointer goes from card to card, and only what is in it changes; `usePreview` moves it. */
export function Preview({ side, onOver, ...inside }: Props) {
  return (
    <aside
      className="preview"
      data-side={side}
      onPointerEnter={() => onOver(true)}
      onPointerLeave={() => onOver(false)}
      onBlur={(event) => {
        if (!event.currentTarget.matches(":hover")) onOver(false);
      }}
    >
      <span className="box" />
      <Swap id={inside.copy.id} place={0} step={0}>
        <Inside {...inside} />
      </Swap>
    </aside>
  );
}
