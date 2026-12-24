import { useEffect, useRef, useState } from "react";
import { codesOf, endingOf, folderOf, siteOf, sizeText, type Copy } from "../../clipboard/state.ts";
import { act, textIn, usePages } from "../../clipboard/store.ts";
import { age } from "../../events/describe.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { noteOfText } from "../../notes/state.ts";
import { saveNote } from "../../notes/store.ts";
import { pasteText, type Outcome } from "../../paste.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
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
              onClick={() => act({ do: "copy", text: written })}
            >
              <Icon name="copy" />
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
  onReadImage: () => void;
}

export function Preview({ copy, missing, side, onOver, onPastePlain, onPasted, onReadImage }: Props) {
  useLanguage();
  const { id, kind, text, title, app, at, pinned, name, colour } = copy;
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
      <Button icon="to-text" disabled={missing} onClick={onReadImage}>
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
    <aside
      className="preview"
      data-side={side}
      data-kind={kind}
      data-named={pinned || undefined}
      onPointerEnter={() => onOver(true)}
      onPointerLeave={() => onOver(false)}
      onBlur={(event) => {
        if (!event.currentTarget.matches(":hover")) onOver(false);
      }}
    >
      {pinned && <Name id={id} name={name} />}
      {body[kind]}
      <footer>
        {button[kind]}
        {pictureFile && <IconButton icon="open" label={t("clipboard.showInFolder")} disabled={missing} onClick={() => act({ do: "show-in-folder", id })} />}
        {(kind === "text" || kind === "link") && (
          <IconButton icon="text" label={t("clipboard.makeNote")} onClick={() => void makeNote().catch(console.error)} />
        )}
        <IconButton
          icon="pin"
          label={t(pinned ? "clipboard.unpin" : "clipboard.pin")}
          aria-pressed={pinned}
          onClick={() => act({ do: "pin", id, pinned: !pinned })}
        />
        <IconButton icon="bin" label={t("clipboard.delete")} onClick={() => act({ do: "delete", id })} />
      </footer>
    </aside>
  );
}
