/** What the tab shows for a typed text, in its order. */

import { entriesOf } from "../../calendar/state.ts";
import type { Copy } from "../../clipboard/state.ts";
import { t } from "../../i18n/index.ts";
import type { Note } from "../../notes/state.ts";
import { answerOf, plannedIn } from "../../search/answer.ts";
import { findCopies, findEvents, findNotes, findSettings, inOrder, varied, type Filter, type Found } from "../../search/rank.ts";
import type { Results } from "../../search/state.ts";
import { ofAnswer, ofPlanned, shownOf, webOf, type Around, type Shown } from "./shown.ts";

interface Kept {
  notes: readonly Note[];
  copies: readonly Copy[];
  /** The disk is read for the first time: a row says so. */
  reading: boolean;
}

/** The rows beside the card. */
const ROWS = 4;

/** What was found, the best first; those of `filter` only. */
function foundFor(filter: Filter, { apps, files }: Results, { notes, copies }: Kept, { typed, now, calendars }: Around): Found[] {
  const all: Record<Exclude<Filter, "all">, () => Found[]> = {
    app: () => apps.map((app) => ({ key: `app ${app.id}`, is: "app", app, rank: app.rank, opens: app.opens })),
    file: () => files.map((file) => ({ key: `file ${file.path}`, is: "file", file, rank: file.rank, opens: file.opens })),
    note: () => findNotes(notes, typed),
    copy: () => findCopies(copies, typed),
    event: () => findEvents(entriesOf(calendars), typed, now.getTime()),
  };
  if (filter !== "all") return inOrder(all[filter]());
  return [...Object.values(all).flatMap((find) => find()), ...findSettings(typed, (page) => t(`search.settings.${page}`))];
}

/** As a row: a note is opened and not ticked, a meeting far away shown and not joined. */
const inRow = (shown: Shown): Shown => (shown.careful && shown.other ? { ...shown, main: shown.other, other: shown.main } : shown);

/** The card first, then the rows; empty when nothing is found. The web comes last, but not with a filter. */
export function listFor(filter: Filter, results: Results, kept: Kept, around: Around): Shown[] {
  const found = foundFor(filter, results, kept, around);
  if (filter !== "all") return asList(found.map((one) => shownOf(one, around)));

  const { typed, now, language } = around;
  const answer = answerOf(typed, now, language);
  let first: Shown[] = answer ? ofAnswer(answer, around) : [];
  const planned = answer ? null : plannedIn(typed, now, language);
  // "Yarın toplantı.docx" is a file before it is a note for tomorrow.
  if (planned && !found.some(({ is, rank }) => (is === "app" || is === "file") && rank < 2)) first = ofPlanned(planned, around);

  const known = new Set(first.map(({ key }) => key));
  const others = found.filter(({ key }) => !known.has(key));
  const room = 1 + ROWS - 1 - Number(kept.reading) - first.length;
  const list = [...first, ...varied(others, room).map((one) => shownOf(one, around))];
  return list.length ? asList([...list, webOf(around)]) : [];
}

const asList = ([best, ...rows]: Shown[]) => (best ? [best, ...rows.map(inRow)] : []);
