import { CLIPBOARD } from "../../assets/theme/island.ts";
import { curve, isStill } from "../../ui/motion.ts";

interface Size {
  width: number;
  height: number;
}

/** A picture that leaves its place for another screen. */
export interface Flight {
  image: HTMLImageElement;
  /** In its own pixels. */
  size: Size;
  /** Where it stood in the window, whole in this room. */
  room: DOMRect;
  /** It has arrived: once is enough, also when the tab was hidden since. */
  over: boolean;
}

const STAGE = ".clipboard-stage";

/** Takes a picture out of its place, to fly to another; `null` when it may not move or is not there yet. */
export function flightOf(picture: HTMLElement | null): Flight | null {
  const image = picture?.querySelector("img");
  if (!picture || !image?.naturalWidth || isStill()) return null;
  const flight = {
    image: image.cloneNode() as HTMLImageElement,
    size: { width: image.naturalWidth, height: image.naturalHeight },
    room: picture.getBoundingClientRect(),
    over: false,
  };
  // Not seen twice.
  picture.style.visibility = "hidden";
  return flight;
}

const scaleIn = (size: Size, room: Size) => Math.min(room.width / size.width, room.height / size.height);

/** How large a picture is when all of it is seen in a room. */
export function wholeIn(size: Size, room: Size): Size {
  const scale = scaleIn(size, room);
  return { width: size.width * scale, height: size.height * scale };
}

/** Flies it to where the picture stands now, over the screens that give way to each other. Gives the end of it. */
export function fly(flight: Flight, to: HTMLElement): (() => void) | undefined {
  const { image, size, room, over } = flight;
  const stage = to.closest<HTMLElement>(STAGE);
  if (!stage || over) return;
  const { flyMs } = CLIPBOARD.read;
  const [around, place] = [stage.getBoundingClientRect(), to.getBoundingClientRect()];
  // The screen may already be sliding in.
  const screen = to.closest(".clipboard");
  place.x -= (screen && Number.parseFloat(getComputedStyle(screen).translate)) || 0;
  image.className = "flying";
  image.ariaHidden = "true";
  Object.assign(image.style, { left: `${place.left - around.left}px`, top: `${place.top - around.top}px`, width: `${place.width}px`, height: `${place.height}px` });
  stage.append(image);
  const [x, y] = [room.left + room.width / 2 - place.left - place.width / 2, room.top + room.height / 2 - place.top - place.height / 2];
  const from = { translate: `${x}px ${y}px`, scale: `${scaleIn(size, room) / scaleIn(size, place)}` };
  const flying = image.animate([from, { translate: "0px 0px", scale: "1" }], { duration: flyMs, easing: curve("--motion-spring") });
  const waiting = to.animate({ opacity: [0, 0] }, { duration: flyMs });
  flying.onfinish = () => {
    flight.over = true;
    image.remove();
  };
  return () => {
    flying.cancel();
    waiting.cancel();
    image.remove();
  };
}

/** The lines of a text come one after the other; the field has it from then on. */
export function comeInLines(field: HTMLTextAreaElement) {
  const { lineMs, nextMs, most, step } = CLIPBOARD.read;
  const lines = document.createElement("div");
  lines.className = "lines";
  lines.inert = true;
  lines.ariaHidden = "true";
  Object.assign(lines.style, { left: `${field.offsetLeft}px`, top: `${field.offsetTop}px`, width: `${field.offsetWidth}px`, height: `${field.offsetHeight}px` });
  const texts = field.value.split("\n");
  const lasts = lineMs + (Math.min(texts.length, most) - 1) * nextMs;
  for (const [i, text] of texts.entries()) {
    const line = document.createElement("span");
    line.textContent = text || " ";
    lines.append(line);
    line.animate({ opacity: [0, 1], translate: [`0px ${step}px`, "0px 0px"] }, { duration: lineMs, delay: Math.min(i, most - 1) * nextMs, easing: "ease-out", fill: "backwards" });
  }
  field.after(lines);
  const waiting = field.animate({ opacity: [0, 0] }, { duration: lasts });
  waiting.onfinish = waiting.oncancel = () => lines.remove();
}
