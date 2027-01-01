import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { NOTES } from "../../assets/theme/island.ts";
import { sizeText } from "../../clipboard/state.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useNow } from "../../island/useNow.ts";
import { readNote } from "../../notes/sentence.ts";
import { endingOf, isPicture, nearnessOf, timeOf, wallOf, type Note, type NoteDraft, type NoteFile, type Tag, type Staged } from "../../notes/state.ts";
import { act, pickFiles, saveNote, useNotePicture } from "../../notes/store.ts";
import { repeatText, whenText } from "../../notes/text.ts";
import { useSettings } from "../../settings.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { ChipText } from "../../ui/ChipText.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { useCardMoves } from "../../ui/useCardMoves.ts";
import { useComes } from "../../ui/useComes.ts";
import { useJustShown } from "../../ui/useJustShown.ts";
import { Dot, ScreenHead } from "./parts.tsx";
import { RepeatChoice } from "./RepeatChoice.tsx";

/** `File Row` in Figma; a picture shows as itself, which makes the row higher. */
function File({ note, file, onPicture }: { note: number; file: NoteFile; onPicture: () => void }) {
  const language = useLanguage();
  const picture = useNotePicture(file);
  useLayoutEffect(onPicture, [picture]);
  const remove = (
    <button type="button" className="remove" aria-label={t("notes.removeFile")} title={t("notes.removeFile")} onClick={() => act({ do: "remove-file", id: note, file: file.id })}>
      <Icon name="close" />
    </button>
  );
  const open = () => act({ do: "open-file", file: file.id });
  if (picture)
    return (
      <li className="picture" data-key={file.id}>
        <button type="button" className="press" aria-label={file.name} title={file.name} onClick={open} />
        <img src={picture} alt="" draggable={false} />
        {remove}
      </li>
    );
  const ending = endingOf(file.name);
  return (
    <li data-key={file.id}>
      <button type="button" className="press" aria-label={file.name} title={file.name} onClick={open} />
      <span className="tile" data-ending={isPicture(file.name) ? "image" : ending?.toLowerCase()}>
        {ending ?? <Icon name="file" />}
      </span>
      <strong>{file.name}</strong>
      <small>{sizeText(file.bytes, language)}</small>
      {remove}
    </li>
  );
}

/** The files of a note, also while it has none, so that the first one is seen coming. */
function Files({ note }: { note: Note }) {
  const isQuiet = useJustShown();
  const [, setPictures] = useState(0);
  const [rows, gone] = useCardMoves<HTMLUListElement, HTMLUListElement>("files", { fromNone: true, isQuiet });
  return (
    <div className="attached-stage" data-empty={!note.files.length || undefined}>
      <ul className="attached" ref={rows}>
        {note.files.map((file) => (
          <File key={file.id} note={note.id} file={file} onPicture={() => setPictures((pictures) => pictures + 1)} />
        ))}
      </ul>
      <ul className="attached gone" ref={gone} inert aria-hidden />
    </div>
  );
}

interface EditorProps {
  note: Note;
  onChange: (part: Partial<NoteDraft>) => void;
  onClose: () => void;
  ref: React.Ref<HTMLDivElement>;
}

/** The time of a note, typed as in a new one, and its repeat. */
function TimeEditor({ note, onChange, onClose, ref }: EditorProps) {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const clock = useNow();
  const now = wallOf(clock);
  const [typed, setTyped] = useState<string | null>(null);
  const read = typed ? readNote(typed, clock, language) : null;
  const shown = note.at === null ? "" : whenText(note.at, now, language, hour12);
  const done = () => {
    // A time alone keeps the repeat it had.
    if (read?.at != null) onChange({ at: read.at, repeat: read.repeat ?? note.repeat });
    return !typed || read?.at != null;
  };
  return (
    <div className="editor" ref={ref}>
      <div className="line">
        <input
          autoFocus
          type="text"
          spellCheck={false}
          maxLength={60}
          aria-label={t("notes.time")}
          placeholder={t("notes.timeHint")}
          value={typed ?? shown}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setTyped(event.target.value)}
          onBlur={done}
          onKeyDown={(event) => {
            if (event.key === "Enter" && done()) onClose();
            if (event.key === "Escape") {
              event.stopPropagation();
              onClose();
            }
          }}
        />
        {typed && read?.at == null && <small data-tone="warning">{t("notes.notRead")}</small>}
        {note.at !== null && (
          <Button
            onClick={() => {
              onChange({ at: null, repeat: null });
              onClose();
            }}
          >
            {t("notes.removeTime")}
          </Button>
        )}
      </div>
      <RepeatChoice
        at={read?.at ?? note.at}
        repeat={read?.repeat ?? note.repeat}
        onChange={(repeat, at) => {
          onChange({ repeat, at });
          setTyped(null);
        }}
      />
    </div>
  );
}

interface Props {
  note: Note;
  tags: Tag[];
  onStaged: (staged: Staged) => void;
  onTick: (note: Note) => void;
  onDelete: (note: Note) => void;
  onBack: () => void;
}

/** A note with its text and its files. What is typed is kept when a field is left, also by closing the island. */
export function OpenNote({ note, tags, onStaged, onTick, onDelete, onBack }: Props) {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const now = wallOf(useNow());
  const [title, setTitle] = useState(note.title);
  const [text, setText] = useState(note.text);
  const [menu, setMenu] = useState<"tag" | "time" | null>(null);
  // Changed on the phone meanwhile.
  const [was, setWas] = useState(note);
  if (was !== note) {
    setWas(note);
    if (note.title !== was.title) setTitle(note.title);
    if (note.text !== was.text) setText(note.text);
  }

  const latest = useRef({ note, title, text });
  useEffect(() => {
    latest.current = { note, title, text };
  });
  const change = (part: Partial<NoteDraft>) => {
    const { note, title, text } = latest.current;
    const { id, tag, at, repeat } = note;
    void saveNote({ id, title: title.trim() || note.title, text, tag, tag_name: null, at, repeat, files: [], ...part });
  };
  const keep = () => {
    const { note, title, text } = latest.current;
    if (!title.trim()) setTitle(note.title);
    if ((title.trim() && title.trim() !== note.title) || text !== note.text) change({});
  };
  useEffect(() => keep, []);

  const tag = tags.find(({ id }) => id === note.tag);
  const at = timeOf(note);
  const done = note.done !== null;
  const near = nearnessOf(note, now);
  const [onTag, onTime] = [menu === "tag", menu === "time"];
  /** The middle of the chip that was pressed: what opens grows out of it. */
  const [from, setFrom] = useState(0);
  const turn = (which: "tag" | "time") => (event: MouseEvent<HTMLElement>) => {
    const { offsetLeft, offsetWidth } = event.currentTarget;
    setFrom(offsetLeft + offsetWidth / 2);
    setMenu(menu === which ? null : which);
  };
  const [choices, editor] = [useComes<HTMLDivElement>(NOTES.menu), useComes<HTMLDivElement>(NOTES.box)];
  return (
    <div className="screen">
      <ScreenHead
        onBack={onBack}
        title={
          <>
            <button type="button" className="chip" aria-expanded={onTag} onClick={turn("tag")}>
              <Dot colour={tag?.colour} />
              <ChipText text={tag?.name ?? t("notes.untagged")} timing={NOTES.chip} />
            </button>
            <button type="button" className="chip time" data-near={near === "past" ? near : undefined} data-asks-text aria-expanded={onTime} onClick={turn("time")}>
              <Icon name="bell" />
              <ChipText text={at === null ? t("notes.addTime") : whenText(at, now, language, hour12)} timing={NOTES.chip} />
              {note.repeat && (
                <>
                  <Icon name="repeat" />
                  {repeatText(note.repeat, language)}
                </>
              )}
            </button>
          </>
        }
      >
        <IconButton icon="clip" label={t("notes.addFile")} onClick={() => void pickFiles().then(onStaged)} />
        <IconButton
          icon="bin"
          label={t("notes.delete")}
          onClick={() => {
            onDelete(note);
            onBack();
          }}
        />
        <Button
          primary={!done}
          onClick={() => {
            onTick(note);
            if (!done) onBack();
          }}
        >
          {t(done ? "notes.notDone" : "notes.done")}
        </Button>
      </ScreenHead>
      <div className="whole" style={{ "--from": `${from}px` } as CSSProperties}>
        <div className="words">
          <input
            className="title"
            type="text"
            spellCheck={false}
            maxLength={200}
            aria-label={t("notes.title")}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            onBlur={keep}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
            }}
          />
          <textarea
            spellCheck={false}
            maxLength={8000}
            aria-label={t("notes.text")}
            placeholder={t("notes.textHint")}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onBlur={keep}
          />
        </div>
        <Files note={note} />
        {onTime && <TimeEditor ref={editor} note={note} onChange={change} onClose={() => setMenu(null)} />}
        {onTag && (
          <div className="menu" ref={choices} role="listbox" aria-label={t("notes.filters")}>
            {[...tags, null].map((one) => (
              <button
                key={one?.id ?? "none"}
                type="button"
                role="option"
                aria-selected={(one?.id ?? null) === note.tag}
                onClick={() => {
                  change({ tag: one?.id ?? null });
                  setMenu(null);
                }}
              >
                <Dot colour={one?.colour} />
                {one?.name ?? t("notes.untagged")}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
