import type { ReactNode } from "react";
import { t, useLanguage } from "../../i18n/index.ts";
import type { Folder, Note, Tag } from "../../notes/state.ts";
import { timeOf, wallOf } from "../../notes/state.ts";
import { whenText } from "../../notes/text.ts";
import { useNow } from "../../island/useNow.ts";
import { useSettings } from "../../settings.ts";
import { Icon } from "../../ui/Icon.tsx";
import { useCardMoves } from "../../ui/useCardMoves.ts";
import { Dot, Tick, Time } from "./parts.tsx";

interface CardProps {
  note: Note;
  tag: Tag | undefined;
  /** Of another tag than the one picked at the top. */
  aside: boolean;
  /** Files are carried over it. */
  over: boolean;
  onOpen: () => void;
}

/** `Note Card` in Figma. */
function Card({ note, tag, aside, over, onOpen }: CardProps) {
  useLanguage();
  const { id, title, at, files, done } = note;
  return (
    <article className="note" data-key={id} data-note={id} data-done={done !== null || undefined} data-aside={aside || undefined} data-over={over || undefined}>
      <button type="button" className="press" aria-label={title} onClick={onOpen} />
      <strong>{title}</strong>
      {at === null && done === null ? <Dot colour={tag?.colour} /> : <Tick note={note} tag={tag} />}
      <footer>
        <Time note={note} />
        {files.length > 0 && (
          <span className="files">
            <Icon name="clip" />
            {files.length}
          </span>
        )}
      </footer>
    </article>
  );
}

/** `New Note Card` in Figma. */
export function NewNote({ over, onClick }: { over: boolean; onClick: () => void }) {
  useLanguage();
  return (
    <button type="button" className="new" data-key="new" data-over={over || undefined} data-asks-text data-takes-focus onClick={onClick}>
      <Icon name="plus" />
      {t("notes.new")}
    </button>
  );
}

interface Props {
  /** Which list it is; another one starts from the top. */
  list: string;
  notes: Note[];
  tags: Tag[];
  /** Its notes come first. */
  picked: number | null;
  /** The note that files are carried over, or `null` beside the notes. */
  over: number | null | undefined;
  /** The list was locked until now. */
  back: boolean;
  onOpen: (id: number) => void;
  onNew: () => void;
}

export function Cards({ list, notes, tags, picked, over, back, onOpen, onNew }: Props) {
  const [cards, gone] = useCardMoves<HTMLDivElement, HTMLDivElement>(list, { oneByOne: back });
  return (
    <div className="stage">
      <div className="cards" ref={cards}>
        <NewNote over={over === null} onClick={onNew} />
        {notes.map((note) => (
          <Card
            key={note.id}
            note={note}
            tag={tags.find(({ id }) => id === note.tag)}
            aside={picked !== null && note.tag !== picked}
            over={over === note.id}
            onOpen={() => onOpen(note.id)}
          />
        ))}
      </div>
      <div className="gone" ref={gone} inert aria-hidden />
    </div>
  );
}

/** `Folder Card` in Figma. */
function FolderCard({ folder, onOpen, onEdit }: { folder: Folder; onOpen: () => void; onEdit: () => void }) {
  const language = useLanguage();
  const { hour12 } = useSettings();
  const now = wallOf(useNow());
  const { tag, notes, next } = folder;
  const at = next && timeOf(next);
  let below: ReactNode = t(notes.length ? "notes.noNext" : "notes.empty");
  if (next && at !== null) below = `${whenText(at, now, language, hour12)}, ${next.title}`;
  return (
    <button type="button" className="folder" data-key={tag?.id ?? "untagged"} onClick={onOpen} onContextMenu={(event) => (event.preventDefault(), onEdit())}>
      <span>
        <Dot colour={tag?.colour} />
        <strong>{tag?.name ?? t("notes.untagged")}</strong>
        <b>{notes.length}</b>
      </span>
      <small>{below}</small>
    </button>
  );
}

interface FoldersProps {
  folders: Folder[];
  onOpen: (tag: number | null) => void;
  onEdit: (tag: Tag) => void;
  onNew: () => void;
}

export function Folders({ folders, onOpen, onEdit, onNew }: FoldersProps) {
  useLanguage();
  const [cards, gone] = useCardMoves<HTMLDivElement, HTMLDivElement>("folders");
  return (
    <div className="stage">
      <div className="folders" ref={cards}>
        {folders.map((folder) => (
          <FolderCard
            key={folder.tag?.id ?? "untagged"}
            folder={folder}
            onOpen={() => onOpen(folder.tag?.id ?? null)}
            onEdit={() => folder.tag && onEdit(folder.tag)}
          />
        ))}
        <button type="button" className="new" data-key="new" data-asks-text onClick={onNew}>
          <Icon name="plus" />
          {t("notes.newTag")}
        </button>
      </div>
      <div className="gone" ref={gone} inert aria-hidden />
    </div>
  );
}
