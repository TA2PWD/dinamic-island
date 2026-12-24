import { useEffect, useRef, useState } from "react";
import { sizeText } from "../../clipboard/state.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useNow } from "../../island/useNow.ts";
import { readNote } from "../../notes/sentence.ts";
import { endingOf, isPicture, nearnessOf, timeOf, wallOf, type Note, type NoteDraft, type NoteFile, type Tag, type Staged } from "../../notes/state.ts";
import { act, pickFiles, saveNote, useNotePicture } from "../../notes/store.ts";
import { repeatText, whenText } from "../../notes/text.ts";
import { useSettings } from "../../settings.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Dot, ScreenHead } from "./parts.tsx";
import { RepeatChoice } from "./RepeatChoice.tsx";

/** `File Row` in Figma; a picture shows as itself. */
function File({ note, file }: { note: number; file: NoteFile }) {
  const language = useLanguage();
  const picture = useNotePicture(file);
  const remove = (
    <button type="button" className="remove" aria-label={t("notes.removeFile")} title={t("notes.removeFile")} onClick={() => act({ do: "remove-file", id: note, file: file.id })}>
      <Icon name="close" />
    </button>
  );
  const open = () => act({ do: "open-file", file: file.id });
  if (picture)
    return (
      <li className="picture">
        <button type="button" className="press" aria-label={file.name} title={file.name} onClick={open} />
        <img src={picture} alt="" draggable={false} />
        {remove}
      </li>
    );
  const ending = endingOf(file.name);
  return (
    <li>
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

/** The time of a note, typed as in a new one, and its repeat. */
function TimeEditor({ note, onChange, onClose }: { note: Note; onChange: (part: Partial<NoteDraft>) => void; onClose: () => void }) {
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
    <div className="editor">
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
  onBack: () => void;
}

/** A note with its text and its files. What is typed is kept when a field is left, also by closing the island. */
export function OpenNote({ note, tags, onStaged, onBack }: Props) {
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
  const turn = (which: "tag" | "time") => setMenu(menu === which ? null : which);
  return (
    <div className="screen">
      <ScreenHead
        onBack={onBack}
        title={
          <>
            <button type="button" className="chip" aria-expanded={onTag} onClick={() => turn("tag")}>
              <Dot colour={tag?.colour} />
              {tag?.name ?? t("notes.untagged")}
            </button>
            <button type="button" className="chip time" data-near={near === "past" ? near : undefined} data-asks-text aria-expanded={onTime} onClick={() => turn("time")}>
              <Icon name="bell" />
              {at === null ? t("notes.addTime") : whenText(at, now, language, hour12)}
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
            act({ do: "delete", id: note.id });
            onBack();
          }}
        />
        <Button
          primary={!done}
          onClick={() => {
            act({ do: "tick", id: note.id, done: !done });
            if (!done) onBack();
          }}
        >
          {t(done ? "notes.notDone" : "notes.done")}
        </Button>
      </ScreenHead>
      <div className="whole" data-files={note.files.length > 0 || undefined}>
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
        {note.files.length > 0 && (
          <ul className="attached">
            {note.files.map((file) => (
              <File key={file.id} note={note.id} file={file} />
            ))}
          </ul>
        )}
        {onTime && <TimeEditor note={note} onChange={change} onClose={() => setMenu(null)} />}
        {onTag && (
          <div className="menu" role="listbox" aria-label={t("notes.filters")}>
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
