import type { ReactNode } from "react";
import type { IconName } from "../../assets/icons/names.ts";
import { t, useLanguage } from "../../i18n/index.ts";
import { LIKED, type Playlist } from "../../music/services.ts";
import { usePicture } from "../../music/store.ts";
import { IconButton } from "../../ui/Button.tsx";
import { Icon, TabIcon } from "../../ui/Icon.tsx";

/** The top row of a screen inside the tab: a way back, its name, and something at the right end. */
export function ScreenHead({ title, onBack, children }: { title: string; onBack: () => void; children?: ReactNode }) {
  useLanguage();
  return (
    <header>
      <IconButton icon="back" label={t("music.back")} onClick={onBack} />
      <h2>{title}</h2>
      {children && <span>{children}</span>}
    </header>
  );
}

/** One thing to say in place of a view, with what can be done about it. */
export function Message({ title, detail, children }: { title: string; detail: string; children?: ReactNode }) {
  return (
    <div className="message">
      <strong>{title}</strong>
      <p>{detail}</p>
      {children}
    </div>
  );
}

/** A cover of a service, or a note until it comes. Its size comes from around it. */
export function Picture({ address }: { address: string | null }) {
  const url = usePicture(address);
  return <span className="cover">{url ? <img src={url} alt="" draggable={false} /> : <TabIcon name="music" selected />}</span>;
}

export function PlaylistCover({ playlist }: { playlist: Playlist }) {
  if (playlist.id !== LIKED) return <Picture address={playlist.picture} />;
  return (
    <span className="cover liked">
      <Icon name="heart-filled" />
    </span>
  );
}

export const nameOf = (playlist: Playlist) => (playlist.id === LIKED ? t("music.liked") : playlist.name);

export const songsOf = (playlist: Playlist) => (playlist.count === null ? "" : t("music.songs", { count: playlist.count }));

interface PlainProps {
  icon: IconName;
  label: string;
  disabled?: boolean;
  pressed?: boolean;
  onClick: () => void;
  /** Drawn in place of the icon alone. */
  children?: ReactNode;
}

/** A small button of the player bar: only its icon. */
export function Plain({ icon, label, disabled, pressed, onClick, children }: PlainProps) {
  return (
    <button type="button" className="plain" aria-label={label} title={label} disabled={disabled} aria-pressed={pressed} onClick={onClick}>
      {children ?? <Icon name={icon} />}
    </button>
  );
}
