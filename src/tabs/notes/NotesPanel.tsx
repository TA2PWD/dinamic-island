import { useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { NOTES } from "../../assets/theme/island.ts";
import { useOver } from "../../dropped.ts";
import { letterOf } from "../../google/state.ts";
import { useGoogle } from "../../google/store.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { draftOf, foldersOf, type Note, type Staged, type Tag } from "../../notes/state.ts";
import { act, ask, saveNote, takeDropped, useNotes } from "../../notes/store.ts";
import { useWanted } from "../../notes/wanted.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Ground } from "../../ui/Ground.tsx";
import { Icon } from "../../ui/Icon.tsx";
import { Locked } from "../../ui/Locked.tsx";
import { Swap } from "../../ui/Swap.tsx";
import { useCameBack } from "../../ui/useCameBack.ts";
import { Cards, Folders, NewNote } from "./Cards.tsx";
import { NoteForm, type Form } from "./NoteForm.tsx";
import { OpenNote } from "./OpenNote.tsx";
import { Dot, ScreenHead } from "./parts.tsx";
import { Place } from "./Place.tsx";
import { TagForm } from "./TagForm.tsx";
import { useHeld } from "./useHeld.ts";
import { useStage, type Scene } from "./useStage.ts";

/** How long it says that a file could not be added. */
const NOTICE_MS = 5000;

type View =
  | { is: "list" | "form" | "place" }
  /** The notes of a tag; `null`: those without one. */
  | { is: "folder"; tag: number | null }
  | { is: "note"; id: number }
  | { is: "tag"; tag: Tag | null };

/** How many steps in from the notes each screen is: a deeper one comes from the right. */
const DEPTH = { list: 0, folder: 1, place: 1, tag: 2, form: 2, note: 2 } as const;

const newForm = (tag: number | null, text = ""): Form => ({ text, files: [], tag, repeat: undefined });

/** The cards, the folders or the first note. */
function Views({ shows, children }: { shows: "cards" | "folders" | "first"; children: ReactNode }) {
  const stage = useStage({ id: shows, is: shows === "folders" ? "folders" : "cards", place: shows === "folders" ? 1 : 0 });
  return (
    <div className="swap" ref={stage}>
      <div className="view" key={shows}>
        {children}
      </div>
    </div>
  );
}

export function NotesPanel() {
  useLanguage();
  const all = useNotes();
  const { notes, tags, deleted, home, problem, unsent } = all;
  const cameBack = useCameBack(all.locked);
  const { accounts } = useGoogle();
  const [view, setView] = useState<View>({ is: "list" });
  /** The folder a deeper screen was opened from. */
  const [folder, setFolder] = useState<{ tag: number | null } | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [refused, setRefused] = useState(0);
  /** The note made by the form that was left last; `null`: none. */
  const [made, setMade] = useState<number | null>(null);
  const [shown, hold] = useHeld(notes);
  const wanted = useWanted();
  const [followed, setFollowed] = useState<typeof wanted>(null);
  if (wanted !== followed) {
    setFollowed(wanted);
    setFolder(null);
    if (wanted) setView({ is: "note", id: wanted.note });
  }

  // What waited for an answer is seen here; what changed on the phone is asked for, and a locked list looked for.
  useEffect(() => act({ do: "seen" }), []);
  useEffect(() => {
    if (!refused) return;
    const timer = setTimeout(() => setRefused(0), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [refused]);

  const toList = () => setView(folder ? { is: "folder", tag: folder.tag } : { is: "list" });
  const write = (text = "") => {
    setMade(null);
    setForm((form) => form ?? newForm(folder?.tag ?? picked, text));
    setView({ is: "form" });
  };
  const leaveForm = (made: number | null = null) => {
    setMade(made);
    setForm(null);
    toList();
  };

  const addTo = (id: number) => (staged: Staged) => {
    setRefused(staged.refused);
    if (staged.files.length) act({ do: "add-files", id, files: staged.files.map((file) => file.id) });
  };
  const addToForm = (staged: Staged) => {
    setRefused(staged.refused);
    setForm((form) => form && { ...form, text: [form.text, staged.text].filter(Boolean).join("\n"), files: [...form.files, ...staged.files] });
  };
  const noteUnder = (on: Element | null) => {
    const id = Number(on?.closest<HTMLElement>("[data-note]")?.dataset.note);
    return notes.some((note) => note.id === id) ? id : null;
  };
  const over = useOver((on) => {
    const id = view.is === "note" ? view.id : noteUnder(on);
    void takeDropped().then((staged) => {
      if (view.is === "form") return addToForm(staged);
      // A note takes files; a text dropped on one becomes a note of its own.
      if (id !== null && staged.text === null) return addTo(id)(staged);
      setRefused(staged.refused);
      const draft = draftOf(staged, folder?.tag ?? picked);
      if (draft) void saveNote(draft);
    });
  });
  const under = over ? noteUnder(over) : undefined;

  // What the screen was about may be gone.
  const open = view.is === "note" ? notes.find(({ id }) => id === view.id) : undefined;
  const ofFolder = view.is === "folder" ? tags.find(({ id }) => id === view.tag) : undefined;
  const filter = tags.some(({ id }) => id === picked) ? picked : null;
  let is = view.is;
  if ((is === "note" && !open) || (is === "form" && !form) || (view.is === "folder" && view.tag !== null && !ofFolder)) is = "list";

  /** What the tab shows, for the way from one screen to the next. */
  const scene: Scene = { id: is, is: "other", place: DEPTH[is] };
  if (is === "list") scene.is = all.folders && (notes.length || tags.length) ? "folders" : "cards";
  if (is === "folder" && view.is === "folder") Object.assign(scene, { id: `folder ${view.tag}`, is: "folder" });
  if (is === "note" && open) Object.assign(scene, { id: `note ${open.id}`, is: "note", card: String(open.id) });
  if (is === "form") Object.assign(scene, { is: "form", card: "new" });
  // The form becomes the card of the note it made.
  if ((is === "list" || is === "folder") && made !== null && shown.some(({ note }) => note.id === made)) scene.card = String(made);
  const stage = useStage(scene);

  const tick = (note: Note) => {
    // The next time of a repeat is not ticked before it shows.
    if (note.done === null && shown.some((one) => one.note.id === note.id && one.ticked)) return;
    hold(note, note.done === null ? "ticked" : null);
    act({ do: "tick", id: note.id, done: note.done === null });
  };
  const remove = (note: Note) => {
    hold(note, "deleted");
    act({ do: "delete", id: note.id });
  };

  // Writing begins a note.
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const { key, target } = event;
    const held = event.metaKey || ((event.ctrlKey || event.altKey) && !event.getModifierState("AltGraph"));
    if ((is !== "list" && is !== "folder") || held || event.isComposing || key.length !== 1 || key === " " || (target as Element).closest?.("input, textarea")) return;
    event.preventDefault();
    write(key);
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  const account = accounts.find(({ id }) => id === home?.account);
  const trouble = home && problem;
  let accountTip = t("notes.account");
  if (trouble) accountTip = problem === "service" && unsent ? t("notes.unsent", { count: unsent }) : t(`notes.problem.${problem}`);
  const right = (
    <span className="right">
      <button type="button" className="account" aria-label={accountTip} title={accountTip} onClick={() => setView({ is: "place" })}>
        {account ? letterOf(account) : <Icon name="computer" />}
        <i data-on={Boolean(trouble) || undefined} />
      </button>
      <span className="views" role="radiogroup" aria-label={t("notes.account")}>
        <Ground timing={NOTES.ground} />
        {[false, true].map((folders) => (
          <button
            key={String(folders)}
            type="button"
            role="radio"
            aria-checked={all.folders === folders}
            aria-label={t(folders ? "notes.viewFolders" : "notes.viewAll")}
            title={t(folders ? "notes.viewFolders" : "notes.viewAll")}
            onClick={() => act({ do: "view", folders })}
          >
            <Icon name={folders ? "folder" : "grid"} />
          </button>
        ))}
      </span>
    </span>
  );

  let notice = null;
  if (refused) notice = <span className="say">{t("notes.refused", { count: refused })}</span>;
  if (deleted !== null)
    notice = (
      <span className="say">
        <strong>{t("notes.deleted", { title: deleted })}</strong>
        <Button primary onClick={() => act({ do: "undo" })}>
          {t("notes.undo")}
        </Button>
      </span>
    );
  const say = (line: string, usual: React.ReactNode, place = 0) => (
    <Swap id={notice ? "notice" : line} place={notice ? 2 : place} className="line">
      {notice ?? usual}
    </Swap>
  );

  let screen;
  if (is === "form" && form) {
    screen = (
      <NoteForm
        form={form}
        tags={tags}
        onChange={(change) => setForm((form) => form && change(form))}
        onStaged={addToForm}
        onBack={() => leaveForm()}
        onSaved={leaveForm}
      />
    );
  } else if (is === "note" && open) {
    screen = <OpenNote key={open.id} note={open} tags={tags} onStaged={addTo(open.id)} onTick={tick} onDelete={remove} onBack={toList} />;
  } else if (view.is === "tag") {
    screen = <TagForm tag={view.tag} tags={tags} onBack={toList} />;
  } else if (is === "place") {
    screen = <Place onBack={() => setView({ is: "list" })} />;
  } else if (view.is === "folder" && is === "folder") {
    const own = shown.filter(({ note }) => note.tag === view.tag);
    const name = (
      <span className="name">
        <Dot colour={ofFolder?.colour} />
        <h2>{ofFolder?.name ?? t("notes.untagged")}</h2>
        <b>{own.length}</b>
      </span>
    );
    const back = () => {
      setFolder(null);
      setView({ is: "list" });
    };
    screen = (
      <>
        <ScreenHead title={say("name", name)} onBack={back} />
        <Cards list="folder" notes={own} tags={tags} picked={null} over={under} back={cameBack} onOpen={(id) => setView({ is: "note", id })} onTick={tick} onNew={() => write()} />
      </>
    );
  } else {
    const chips = (
      <span className="chips" role="group" aria-label={t("notes.filters")} onWheel={({ currentTarget, deltaY }) => (currentTarget.scrollLeft += deltaY)}>
        <Ground timing={NOTES.ground} />
        <button type="button" className="chip" aria-pressed={filter === null} onClick={() => setPicked(null)}>
          {t("notes.all")} <b>{notes.length}</b>
        </button>
        {tags.map((tag) => (
          <button
            key={tag.id}
            type="button"
            className="chip"
            aria-pressed={filter === tag.id}
            onClick={() => setPicked(filter === tag.id ? null : tag.id)}
            onContextMenu={(event) => {
              event.preventDefault();
              setView({ is: "tag", tag });
            }}
          >
            <Dot colour={tag.colour} />
            {tag.name} <b>{notes.filter((note) => note.tag === tag.id).length}</b>
          </button>
        ))}
        <IconButton icon="plus" label={t("notes.newTag")} data-asks-text onClick={() => setView({ is: "tag", tag: null })} />
      </span>
    );
    const empty = !notes.length && !tags.length;
    let shows: "cards" | "folders" | "first" = "cards";
    let body;
    if (empty) {
      shows = "first";
      body = (
        <div className="first">
          <NewNote over={under === null} onClick={() => write()} />
          <strong>{t("notes.hint")}</strong>
          <p>{t("notes.example")}</p>
        </div>
      );
    } else if (all.folders) {
      shows = "folders";
      body = (
        <Folders
          folders={foldersOf(all)}
          onOpen={(tag) => {
            setFolder({ tag });
            setView({ is: "folder", tag });
          }}
          onEdit={(tag) => setView({ is: "tag", tag })}
          onNew={() => setView({ is: "tag", tag: null })}
        />
      );
    } else {
      const first = filter === null ? shown : [...shown.filter(({ note }) => note.tag === filter), ...shown.filter(({ note }) => note.tag !== filter)];
      body = (
        <Cards
          list={`all ${filter}`}
          notes={first}
          tags={tags}
          picked={filter}
          over={under}
          back={cameBack}
          onOpen={(id) => setView({ is: "note", id })}
          onTick={tick}
          onNew={() => write()}
        />
      );
    }
    let head: React.ReactNode = chips;
    if (empty) head = <span />;
    else if (all.folders) head = <h2>{t("notes.viewFolders")}</h2>;
    screen = (
      <>
        <header>
          {all.locked
            ? say("locked", <Locked title={t("notes.locked")} detail={t("notes.lockedDetail")} look={() => ask({ do: "look" })} />, 1)
            : say(all.folders ? "folders" : "tags", head, all.folders ? 1 : 0)}
          {right}
        </header>
        <Views shows={shows}>{body}</Views>
      </>
    );
  }
  return (
    <div className="swap notes-tab" ref={stage}>
      <div className="notes" key={scene.id}>
        {screen}
      </div>
    </div>
  );
}
