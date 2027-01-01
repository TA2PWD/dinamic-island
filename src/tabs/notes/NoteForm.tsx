import { useRef, useState, type CSSProperties } from "react";
import { NOTES } from "../../assets/theme/island.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { useNow } from "../../island/useNow.ts";
import { readNote, typedTag } from "../../notes/sentence.ts";
import { firstOf, freeColour, hashOf, tagNamed, tagsLike, wallOf, type NoteFile, type Repeat, type Tag, type Staged } from "../../notes/state.ts";
import { pickFiles, saveNote } from "../../notes/store.ts";
import { repeatText, whenText } from "../../notes/text.ts";
import { useSettings } from "../../settings.ts";
import { Button } from "../../ui/Button.tsx";
import { ChipText } from "../../ui/ChipText.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { useCardMoves } from "../../ui/useCardMoves.ts";
import { useComes } from "../../ui/useComes.ts";
import { useJustShown } from "../../ui/useJustShown.ts";
import { Dot, ScreenHead } from "./parts.tsx";
import { RepeatChoice } from "./RepeatChoice.tsx";
import { useMarks } from "./useMarks.ts";

/** A new note that is being written. Kept by the panel, so that it outlives the island closing. */
export interface Form {
  text: string;
  files: NoteFile[];
  /** The folder it is written in. */
  tag: number | null;
  /** Chosen by hand; `undefined`: as the sentence says. */
  repeat: Repeat | null | undefined;
}

interface Props {
  form: Form;
  tags: Tag[];
  onChange: (change: (form: Form) => Form) => void;
  onStaged: (staged: Staged) => void;
  onBack: () => void;
  /** With the new note. */
  onSaved: (id: number) => void;
}

export function NoteForm({ form, tags, onChange, onStaged, onBack, onSaved }: Props) {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const clock = useNow();
  const now = wallOf(clock);
  const field = useRef<HTMLTextAreaElement>(null);
  const behind = useMarks<HTMLDivElement>();
  const isQuiet = useJustShown();
  const [chips, gone] = useCardMoves<HTMLDivElement, HTMLDivElement>("chips", { isQuiet });
  const list = useComes<HTMLDivElement>(NOTES.menu);
  const choice = useComes<HTMLDivElement>(NOTES.box);
  /** The middle of the repeat chip: its choices grow out of it. */
  const [from, setFrom] = useState(0);
  const [caret, setCaret] = useState(form.text.length);
  /** The place of a "#" whose list was closed. */
  const [closed, setClosed] = useState<number | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  // The first line is the title with its time and tag, the rest is the text.
  const [line, ...more] = form.text.split("\n");
  const read = readNote(line, clock, language);
  const repeat = form.repeat === undefined ? read.repeat : form.repeat;
  let at = read.at;
  if (at === null && repeat) at = (Math.floor(now / 1440) + 1) * 1440 + 9 * 60;
  if (at !== null && repeat) at = firstOf(repeat, at, now);
  const known = read.tag ? tagNamed(tags, read.tag) : tags.find(({ id }) => id === form.tag);
  const tagName = known?.name ?? read.tag;
  // Only a file needs no words.
  const title = read.title || (tagName && !form.files.length ? "" : (form.files[0]?.name ?? ""));

  const typed = caret <= line.length ? typedTag(line, caret) : null;
  const typing = typed && typed.from !== closed && (!read.tag || read.marks.some(({ kind, from }) => kind === "tag" && from === typed.from)) ? typed : null;
  const isNew = typing !== null && typing.name !== "" && !tagNamed(tags, typing.name);
  const like = typing ? tagsLike(tags, typing.name).slice(0, isNew ? 2 : 3) : [];

  const change = (part: Partial<Form>) => {
    setFailed(false);
    onChange((form) => ({ ...form, ...part }));
  };
  const pick = (tag: Tag | null) => {
    if (!typing) return;
    const written = tag ? hashOf(tag) : `#${typing.name}`;
    const before = form.text.slice(0, typing.from) + written;
    const after = form.text.slice(typing.from + 1 + typing.name.length).replace(/^ ?/, " ");
    change({ text: before + after });
    setClosed(null);
    setCaret(before.length + 1);
    requestAnimationFrame(() => {
      field.current?.focus();
      field.current?.setSelectionRange(before.length + 1, before.length + 1);
    });
  };
  const save = async () => {
    if (!title || saving) return;
    setSaving(true);
    const files = form.files.map(({ id }) => id);
    const text = more.join("\n").trim();
    const id = await saveNote({ id: null, title, text, tag: read.tag ? null : form.tag, tag_name: read.tag, at, repeat, files });
    setSaving(false);
    if (id === null) setFailed(true);
    else onSaved(id);
  };

  const pieces = [];
  let last = 0;
  // The "#" alone has no name yet, but its list opens at it.
  const marks = [...read.marks];
  if (typing && !marks.some(({ from }) => from === typing.from)) marks.push({ from: typing.from, until: typing.from + 1, kind: "tag" });
  for (const { from, until, kind } of marks.toSorted((a, b) => a.from - b.from)) {
    const own = typing?.from === from;
    pieces.push(
      line.slice(last, from),
      <mark key={from} data-kind={kind} data-typed={own || undefined} data-colour={kind === "tag" ? (known?.colour ?? freeColour(tags)) : undefined}>
        {line.slice(from, until)}
      </mark>,
    );
    last = until;
  }
  pieces.push(form.text.slice(last));

  return (
    <form
      className="screen"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <ScreenHead title={t("notes.new")} onBack={onBack}>
        {failed && <small data-tone="error">{t("notes.failed")}</small>}
        <Button primary type="submit" disabled={!title || saving}>
          {t("notes.save")}
        </Button>
      </ScreenHead>
      <div className="field" style={{ "--from": `${from}px` } as CSSProperties}>
        <div className="writing">
          <div ref={behind} aria-hidden>
            {pieces}
            {/* A line that is still empty has a height too. */}
            {"\u200b"}
          </div>
          <textarea
            ref={field}
            autoFocus
            spellCheck={false}
            maxLength={8000}
            aria-label={t("notes.field")}
            placeholder={t("notes.example")}
            value={form.text}
            onFocus={({ currentTarget }) => currentTarget.setSelectionRange(form.text.length, form.text.length)}
            onChange={({ currentTarget }) => {
              setCaret(currentTarget.selectionEnd);
              change({ text: currentTarget.value });
            }}
            onSelect={({ currentTarget }) => setCaret(currentTarget.selectionEnd)}
            onScroll={({ currentTarget }) => behind.current?.scrollTo(0, currentTarget.scrollTop)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Escape" && typing) {
                // Only the list, not the island.
                event.stopPropagation();
                setClosed(typing.from);
              }
              if (event.key !== "Enter" || event.shiftKey) return;
              event.preventDefault();
              if (typing && (like.length || isNew)) pick(like[0] ?? null);
              else void save();
            }}
          />
          {typing && (like.length > 0 || isNew) && (
            <div className="menu" ref={list} role="listbox" aria-label={t("notes.filters")}>
              {like.map((tag, i) => (
                <button key={tag.id} type="button" role="option" aria-selected={i === 0} onClick={() => pick(tag)}>
                  <Dot colour={tag.colour} />
                  {tag.name}
                </button>
              ))}
              {isNew && (
                <button type="button" role="option" aria-selected={!like.length} onClick={() => pick(null)}>
                  <Icon name="plus" />
                  <small>{t("notes.makeTag", { name: typing.name })}</small>
                </button>
              )}
            </div>
          )}
        </div>
        {choosing && !typing && <RepeatChoice ref={choice} at={read.at} repeat={repeat} onChange={(repeat) => change({ repeat })} />}
        <div className="chips-stage">
          <div className="chips" ref={chips}>
            {tagName && (
              <span className="chip" data-key="tag" key="tag">
                <Dot colour={known?.colour ?? freeColour(tags)} />
                <ChipText text={tagName} timing={NOTES.chip} alone />
              </span>
            )}
            {at !== null && (
              <span className="chip" data-key="time" key="time">
                <Icon name="bell" />
                <ChipText text={whenText(at, now, language, hour12)} timing={NOTES.chip} alone />
              </span>
            )}
            {at !== null && (
              <button
                type="button"
                className="chip"
                data-key="repeat"
                key="repeat"
                aria-expanded={choosing}
                title={t("notes.repeat.label")}
                onClick={({ currentTarget }) => {
                  setFrom(currentTarget.offsetLeft + currentTarget.offsetWidth / 2);
                  setChoosing(!choosing);
                }}
              >
                <Icon name="repeat" />
                <ChipText text={repeat ? repeatText(repeat, language) : ""} timing={NOTES.chip} alone />
              </button>
            )}
            {form.files.map((file) => (
              <button
                key={file.id}
                type="button"
                className="chip file"
                data-key={file.id}
                title={t("notes.removeFile")}
                onClick={() => onChange((form) => ({ ...form, files: form.files.filter(({ id }) => id !== file.id) }))}
              >
                <span>{file.name}</span>
                <Icon name="close" />
              </button>
            ))}
            <button type="button" className="chip" data-key="add" key="add" onClick={() => void pickFiles().then(onStaged)}>
              <Icon name="clip" />
              {t("notes.addFile")}
            </button>
          </div>
          <div className="chips gone" ref={gone} inert aria-hidden />
        </div>
      </div>
    </form>
  );
}
