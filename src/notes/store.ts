import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect, useEffectEvent, useState } from "react";
import { rustState } from "../rustState.ts";
import { NO_NOTES, isPicture, type Colour, type NoteDraft, type NoteFile, type Notes, type NotesAction } from "./state.ts";

export const { use: useNotes, start: startNotes, act } = rustState<Notes, NotesAction>("notes", NO_NOTES);

/** Adds a note or changes one; its id, or `null` when it was not kept. */
export async function saveNote(draft: NoteDraft): Promise<number | null> {
  if (isTauri()) return invoke<number | null>("save_note", { draft }).catch((error) => (console.error(error), null));
  console.info("save_note", draft);
  return 0;
}

/** Adds a tag or changes one; `null` when another one has the name. */
export async function saveTag(draft: { id: number | null; name: string; colour: Colour }): Promise<number | null> {
  if (isTauri()) return invoke<number | null>("save_tag", { draft }).catch((error) => (console.error(error), null));
  console.info("save_tag", draft);
  return 0;
}

/** Files copied for a note. `refused`: how many were folders, too large or unreadable. */
export interface Staged {
  files: NoteFile[];
  refused: number;
}

const stage = async (command: string): Promise<Staged> => {
  const nothing: Staged = { files: [], refused: 0 };
  return isTauri() ? invoke<Staged>(command).catch((error) => (console.error(error), nothing)) : nothing;
};

/** The user picks them in Windows' own window. */
export const pickFiles = () => stage("pick_files");
/** Those that were just let go over the island. */
export const takeDropped = () => stage("take_dropped_files");

/** The same as `FilesOver` in src-tauri/src/lib.rs; in the pixels of the window. */
type FilesOver = { kind: "over" | "dropped"; x: number; y: number } | { kind: "gone" };

function followFiles(told: (over: FilesOver) => void): () => void {
  if (!isTauri()) return () => {};
  const listening = listen<FilesOver>("island://files", ({ payload }) => told(payload));
  return () => void listening.then((stop) => stop()).catch(console.error);
}

/** Calls `came` when files are carried over the island. */
export function useFilesComing(came: () => void) {
  const onCome = useEffectEvent(came);
  useEffect(() => {
    let here = false;
    return followFiles(({ kind }) => {
      if (kind === "over" && !here) onCome();
      here = kind === "over";
    });
  }, []);
}

/** The element under files that are carried over the island, and `dropped` when they are let go there. */
export function useFilesOver(dropped: (on: Element | null) => void): Element | null {
  const [over, setOver] = useState<Element | null>(null);
  const onDrop = useEffectEvent(dropped);
  useEffect(() => {
    const stop = followFiles((told) => {
      const on = told.kind === "gone" ? null : document.elementFromPoint(told.x / devicePixelRatio, told.y / devicePixelRatio);
      setOver(told.kind === "over" ? on : null);
      if (told.kind === "dropped") onDrop(on);
    });
    return () => {
      stop();
      setOver(null);
    };
  }, []);
  return over;
}

/** The small picture of a file; `null` until it is read, and for a file that is none. */
export function useNotePicture({ id, name }: NoteFile): string | null {
  const [url, setUrl] = useState<string | null>(null);
  const picture = isPicture(name);
  useEffect(() => {
    if (!isTauri() || !picture) return;
    let made: string | null = null;
    let here = true;
    invoke<ArrayBuffer>("note_picture", { file: id })
      .then((bytes) => {
        if (!here || !bytes.byteLength) return;
        made = URL.createObjectURL(new Blob([bytes]));
        setUrl(made);
      })
      .catch(console.error);
    return () => {
      here = false;
      if (made) URL.revokeObjectURL(made);
      setUrl(null);
    };
  }, [id, picture]);
  return url;
}
