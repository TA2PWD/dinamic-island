import { useState } from "react";
import { CLAUDE } from "../../assets/theme/island.ts";
import type { Request } from "../../claude/state.ts";
import { act } from "../../claude/store.ts";
import { isStill } from "../../ui/motion.ts";

/** What the user has just answered. */
export interface Answer {
  request: Request;
  allow: boolean;
  /** Its card says so; after that only the row of its session does. */
  onCard: boolean;
}

export type OnAnswer = (request: Request, allow: boolean) => void;

/** Claude Code has the answer at once, and the request is gone then. Here its card stays a moment longer, to show what was answered. */
export function useAnswers(): [Answer[], OnAnswer] {
  const [answers, setAnswers] = useState<Answer[]>([]);
  const answer: OnAnswer = (request, allow) => {
    act({ do: "answer", id: request.id, allow });
    if (isStill()) return;
    const others = (all: Answer[]) => all.filter((one) => one.request.id !== request.id);
    setAnswers((all) => [...others(all), { request, allow, onCard: true }]);
    setTimeout(() => setAnswers((all) => all.map((one) => (one.request.id === request.id ? { ...one, onCard: false } : one))), CLAUDE.answeredMs);
    setTimeout(() => setAnswers(others), CLAUDE.markedMs);
  };
  return [answers, answer];
}

/** The requests that are shown: those that wait, and those that were just answered, in their place. */
export function shownOf(requests: readonly Request[], answers: readonly Answer[]): Request[] {
  const held = answers.filter(({ onCard }) => onCard).map(({ request }) => request);
  return [...requests.filter(({ id }) => !held.some((one) => one.id === id)), ...held].sort((a, b) => a.id - b.id);
}

/** What the lists know its card by: the same as the row of its session, so that the one becomes the other. Another one of the same session has a card of its own. */
export const keyOf = (request: Request, shown: readonly Request[]) =>
  shown.find(({ session }) => session === request.session)?.id === request.id ? request.session : `${request.session}-${request.id}`;
