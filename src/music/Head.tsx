import { useState } from "react";
import { Icon, TabIcon } from "../ui/Icon.tsx";
import { useGiveWay } from "./useGiveWay.ts";

/** The cover beside the title. */
export interface Art {
  /** What it is the cover of, to know the same one again when its picture comes from somewhere else. */
  of: string;
  /** The picture comes from the service itself, and not from Windows. */
  service: boolean;
  /** `null` without one, `undefined` while it is on its way. */
  url: string | null | undefined;
  liked: boolean;
}

/** The cover of what the player shows. The one before stays until the new one is there, and then gives way to it. */
export function HeadCover({ art }: { art: Art }) {
  const [{ shown, turn }, setShown] = useState({ shown: art, turn: 0 });
  if (art.url !== undefined && (art.url !== shown.url || art.liked !== shown.liked || art.of !== shown.of || art.service !== shown.service)) {
    // The same cover from somewhere else, and the first one to come, take their place unseen.
    const same = shown.url === undefined || (art.of === shown.of && art.service !== shown.service);
    const looks = art.url === shown.url && art.liked === shown.liked;
    setShown({ shown: art, turn: same || looks ? turn : turn + 1 });
  }
  const cover = useGiveWay<HTMLSpanElement>(turn, "cover");
  const { url, liked } = shown;
  return (
    <span className={liked ? "cover liked" : "cover"} ref={cover}>
      {liked ? <Icon name="heart-filled" /> : url ? <img src={url} alt="" draggable={false} decoding="sync" /> : <TabIcon name="music" selected />}
    </span>
  );
}

/** The title and what is under it; each fades when it says something else. */
export function HeadWords({ title, detail, says = detail }: { title: string; detail: string; says?: string }) {
  const strong = useGiveWay<HTMLElement>(title, "words");
  const span = useGiveWay<HTMLSpanElement>(says, "words");
  return (
    <>
      <strong title={title} ref={strong}>
        {title}
      </strong>
      <span title={detail} ref={span}>
        {says}
      </span>
    </>
  );
}
