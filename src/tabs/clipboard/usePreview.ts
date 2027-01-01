import { useLayoutEffect, useRef } from "react";
import { CLIPBOARD, SWAP } from "../../assets/theme/island.ts";
import { curve, isStill } from "../../ui/motion.ts";

interface Spot {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface Drawn {
  id: number | null;
  preview: HTMLElement | null;
  spot: Spot | null;
}

/** What comes one after the other in the preview; a picture comes out of its card instead. */
const PARTS = ".name, .whole, .link > *, .codes > i, .codes dl > div, .file > .tile, .file > div, footer > *";

/** Where it stands over the cards, without what moves it now. */
function spotIn(place: HTMLElement, element: HTMLElement): Spot {
  const spot = { left: 0, top: 0, width: element.offsetWidth, height: element.offsetHeight };
  for (let at: HTMLElement | null = element; at && at !== place; at = at.offsetParent as HTMLElement | null) {
    spot.left += at.offsetLeft;
    spot.top += at.offsetTop;
  }
  for (let at = element.parentElement; at && at !== place; at = at.parentElement) spot.top -= at.scrollTop;
  return spot;
}

/** From the middle of one to the middle of the other. */
const between = (from: Spot, to: Spot) => `${to.left + to.width / 2 - from.left - from.width / 2}px ${to.top + to.height / 2 - from.top - from.height / 2}px`;
const sizes = ({ left, top, width, height }: Spot, from: Spot) => ({ translate: `${left - from.left}px ${top - from.top}px`, width: `${width}px`, height: `${height}px` });

const cardOf = (place: HTMLElement, id: number) => place.querySelector<HTMLElement>(`.cards > [data-key="${id}"]`);

/** How a picture that is whole in the preview looks where its card shows only the middle of it. */
function pictureAt(place: HTMLElement, large: HTMLElement, card: HTMLElement): Keyframe | null {
  const image = card.querySelector("img");
  if (!image?.naturalWidth) return null;
  const [small, whole] = [spotIn(place, card), spotIn(place, large)];
  const [across, down] = [image.naturalWidth, image.naturalHeight];
  const scale = Math.max(small.width / across, small.height / down) / Math.min(whole.width / across, whole.height / down);
  const cut = (all: number, seen: number) => Math.max(0, (all - seen / scale) / 2);
  return {
    translate: between(whole, small),
    scale: `${scale}`,
    clipPath: `inset(${cut(whole.height, small.height)}px ${cut(whole.width, small.width)}px round calc(var(--size-radius-lg) / ${scale}))`,
  };
}
const PICTURE: Keyframe = { translate: "0px 0px", scale: "1", clipPath: "inset(0px 0px round var(--size-radius-md))" };

/** The cards beside the preview lie over it while it comes out from behind them. */
function raise(place: HTMLElement, { left }: Spot, ms: number) {
  for (const card of place.querySelectorAll<HTMLElement>(".cards > *"))
    if (left ? card.offsetLeft < left : card.offsetLeft >= place.clientWidth / 2) card.animate({ zIndex: ["1", "1"] }, { duration: ms });
}

/**
 * Moves the preview: it grows out of its card into the other half of the cards, a picture along with it, and shrinks back; when it belongs
 * on the other side it glides there. `place` holds the cards and the preview, which lies in the second element.
 */
export function usePreview(id: number | null) {
  const place = useRef<HTMLDivElement>(null);
  const over = useRef<HTMLDivElement>(null);
  const last = useRef<Drawn>({ id: null, preview: null, spot: null });

  useLayoutEffect(() => {
    const [root, layer] = [place.current, over.current];
    if (!root || !layer) return;
    const preview = layer.querySelector<HTMLElement>(":scope > :not([inert])");
    const spot = preview && spotIn(root, preview);
    const before = last.current;
    last.current = { id, preview, spot };
    if (isStill()) return;
    const box = preview?.querySelector<HTMLElement>(".box");

    if (preview && spot && box && id !== null && !before.preview) {
      for (const old of layer.querySelectorAll(":scope > [inert]")) old.remove();
      const card = cardOf(root, id);
      if (!card) return;
      const { ms, waitMs, partMs, nextMs, step } = CLIPBOARD.grow;
      const way = { duration: ms, easing: curve("--motion-spring") };
      raise(root, spot, ms);
      box.animate([sizes(spotIn(root, card), spot), sizes(spot, spot)], way);
      const picture = preview.querySelector<HTMLElement>(".picture");
      const from = picture && pictureAt(root, picture, card);
      if (from) picture.animate([from, PICTURE], way);
      preview
        .querySelectorAll(from ? PARTS : `${PARTS}, .picture`)
        .forEach((part, i) =>
          part.animate({ opacity: [0, 1], translate: [`0px ${step}px`, "0px 0px"] }, { duration: partMs, delay: waitMs + i * nextMs, easing: "ease-out", fill: "backwards" }),
        );
    } else if (!preview && before.preview && before.spot && before.id !== null) {
      const copy = before.preview.cloneNode(true) as HTMLElement;
      copy.inert = true;
      copy.ariaHidden = "true";
      layer.append(copy);
      const { ms, partMs } = CLIPBOARD.shrink;
      const [card, old] = [cardOf(root, before.id), copy.querySelector<HTMLElement>(".box")];
      const end = (animation: Animation) => (animation.onfinish = animation.oncancel = () => copy.remove());
      if (!card || !old) return void end(copy.animate({ opacity: [1, 0] }, { duration: SWAP.outMs, easing: "ease-out", fill: "forwards" }));
      const way = { duration: ms, easing: curve("--motion-clipboard-curve"), fill: "forwards" } as const;
      raise(root, before.spot, ms);
      end(old.animate([sizes(before.spot, before.spot), sizes(spotIn(root, card), before.spot)], way));
      const picture = copy.querySelector<HTMLElement>(".picture");
      const to = picture && pictureAt(root, picture, card);
      if (to) picture.animate([PICTURE, to], way);
      for (const part of copy.querySelectorAll(to ? PARTS : `${PARTS}, .picture`)) part.animate({ opacity: [1, 0] }, { duration: partMs, easing: "ease-out", fill: "forwards" });
    } else if (preview && spot && before.spot && before.spot.left !== spot.left) {
      const { translate } = getComputedStyle(preview);
      const moved = translate === "none" ? 0 : parseFloat(translate);
      preview.animate({ translate: [`${before.spot.left + moved - spot.left}px 0px`, "0px 0px"] }, { duration: CLIPBOARD.grow.ms, easing: curve("--motion-spring") });
    }
  });

  // What changes while the tab is hidden does not move once it shows.
  useLayoutEffect(() => () => void (last.current = { id: null, preview: null, spot: null }), []);
  return [place, over] as const;
}
