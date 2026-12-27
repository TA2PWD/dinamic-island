// Runs in the page of YouTube Music, and nowhere else. A function: youtube.rs calls it with what to do, or with
// nothing, and always gets back what the page shows. It reads fields of the page that nobody promised to keep, so
// whatever is missing is told as null.
(ask, value) => {
  if (location.host !== "music.youtube.com") return null;

  const NEXT = 9;
  const PAGES = 8;
  const one = (selector) => document.querySelector(selector);
  const attempt = (read) => {
    try {
      return read() ?? null;
    } catch {
      return null;
    }
  };
  const text = (words) => attempt(() => words.simpleText ?? words.runs.map((run) => run.text).join(""));
  const player = one("#movie_player");
  const video = one("video");
  const ad = !!player?.classList.contains("ad-showing");
  const store = attempt(() => one("#queue").queue.store.store);

  /** Every value under `key`, wherever it is. */
  const all = (from, key, found = []) => {
    if (from && typeof from === "object") {
      for (const [name, inside] of Object.entries(from)) {
        if (name === key) found.push(inside);
        else all(inside, key, found);
      }
    }
    return found;
  };
  /** The smallest picture that is still at least `size` wide, or else the last one. */
  const picture = (thumbnails, size) => attempt(() => (thumbnails.find((one) => one.width >= size) ?? thumbnails.at(-1)).url);

  const track = (item) => {
    const row = item.playlistPanelVideoRenderer ?? item.playlistPanelVideoWrapperRenderer?.primaryRenderer?.playlistPanelVideoRenderer;
    if (!row) return null;
    return {
      id: row.videoId ?? null,
      title: text(row.title),
      artist: text(row.shortBylineText ?? row.longBylineText),
      length: text(row.lengthText),
      picture: picture(attempt(() => row.thumbnail.thumbnails), 64),
      selected: !!row.selected,
    };
  };

  /** The account and the playlists, read by the page itself. It takes a moment: the state has them once they are there. */
  const read = async () => {
    const net = one("ytmusic-app")?.networkManager;
    if (!net || window.dinamicIsland) return;
    window.dinamicIsland = { done: false };
    const playlists = [];
    let failed = false;
    try {
      let answer = await net.fetch("/browse", { browseId: "FEmusic_liked_playlists" });
      for (let page = 0; page < PAGES; page++) {
        for (const item of all(answer, "musicTwoRowItemRenderer")) {
          const id = attempt(() => item.navigationEndpoint.browseEndpoint.browseId);
          if (!id?.startsWith("VL")) continue;
          const pictures = attempt(() => item.thumbnailRenderer.musicThumbnailRenderer.thumbnail.thumbnails);
          playlists.push({ id: id.slice(2), name: text(item.title), about: attempt(() => item.subtitle.runs.at(-1).text), picture: picture(pictures, 176) });
        }
        const more = all(answer, "nextContinuationData")[0]?.continuation ?? all(answer, "continuationCommand")[0]?.token;
        if (!more) break;
        answer = await net.fetch("/browse", { continuation: more });
      }
    } catch {
      failed = !playlists.length;
    }
    const liked = await net.fetch("/browse", { browseId: "VLLM" }).catch(() => null);
    const menu = await net.fetch("/account/account_menu", {}).catch(() => null);
    window.dinamicIsland = {
      done: true,
      failed,
      playlists,
      liked: text(all(liked, "secondSubtitle")[0]),
      account: text(all(menu, "accountName")[0]),
    };
  };

  const heart = one("ytmusic-player-bar ytmusic-like-button-renderer") ?? one("ytmusic-like-button-renderer");
  const bar = one("ytmusic-player-bar");
  const queue = () => store.getState().queue;
  const does = {
    // In seconds.
    seek: () => player.seekTo(value, true),
    // To the song with this id: the next one, when it is there twice.
    jump: () => {
      const ids = queue().items.map((item) => track(item)?.id);
      const at = ids.indexOf(value, queue().items.findIndex((item) => track(item)?.selected) + 1);
      if (at >= 0) store.dispatch({ type: "SET_INDEX", payload: at });
    },
    // The page's own buttons.
    shuffle: () => {
      if (!!queue().shuffleEnabled !== value) bar.onShuffleButtonClick();
    },
    repeat: () => {
      for (let press = 0; press < 3 && queue().repeatMode !== value; press++) bar.onRepeatButtonClick();
    },
    like: () => heart.updateLikeStatus(value ? "LIKE" : "INDIFFERENT"),
    volume: () => player.setVolume(Math.min(100, Math.max(0, value.to ?? player.getVolume() + value.by))),
    read,
  };
  if (ask) attempt(does[ask]);

  const shown = attempt(queue);
  const items = shown?.items?.map(track) ?? [];
  const about = attempt(() => player.getVideoData());
  const at = items.findIndex((item) => item?.selected);
  return {
    // Not known until the page has been read.
    signedIn: attempt(() => window.ytcfg.get("LOGGED_IN")),
    // The name Windows is told, to know the page's session by.
    told: attempt(() => navigator.mediaSession.metadata.title),
    id: about?.video_id ?? null,
    list: attempt(() => player.getPlaylistId()) ?? new URLSearchParams(location.search).get("list"),
    paused: video ? video.paused : null,
    // In seconds.
    position: video ? video.currentTime : null,
    ad,
    liked: heart ? heart.getAttribute("like-status") === "LIKE" : null,
    shuffle: !!shown?.shuffleEnabled,
    repeat: shown?.repeatMode ?? null,
    volume: attempt(() => player.getVolume()),
    now: items[at] ?? null,
    next: at < 0 ? [] : items.slice(at + 1, at + 1 + NEXT),
    reading: !!window.dinamicIsland,
    library: window.dinamicIsland?.done ? window.dinamicIsland : null,
  };
}
