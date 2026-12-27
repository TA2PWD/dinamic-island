import { invoke, isTauri } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { rustState } from "../rustState.ts";
import { NO_NOTES, isPicture, type Colour, type NoteDraft, type NoteFile, type Notes, type NotesAction, type Staged } from "./state.ts";

export const { use: useNotes, start: startNotes, act, ask } = rustState<Notes, NotesAction>("notes", NO_NOTES);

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

const stage = async (command: string): Promise<Staged> => {
  const nothing: Staged = { files: [], refused: 0, text: null, title: null };
  return isTauri() ? invoke<Staged>(command).catch((error) => (console.error(error), nothing)) : nothing;
};

/** The user picks them in Windows' own window. */
export const pickFiles = () => stage("pick_files");
/** What was just let go over the island. */
export const takeDropped = () => stage("take_dropped_files");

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
