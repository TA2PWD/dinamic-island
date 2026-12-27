import assert from "node:assert/strict";
import { test } from "node:test";
import { NONE, type Music } from "../../music/state.ts";
import { SKIP_MS, isVideo, joined, shownOf, skipTo, stageOf, viewsOf } from "./views.ts";

const song = { title: "Sürahi", artist: "Sagopa Kajmer", album: "", length: 60_000 };
const music: Music = { ...NONE, song, here: true, service: "spotify", position: 20_000 };

test("what changes the volume while it waits goes in one", () => {
  assert.deepEqual(joined(null, { by: 5 }), { by: 5 });
  assert.deepEqual(joined({ by: 5 }, { by: 5 }), { by: 10 });
  assert.deepEqual(joined({ to: 98 }, { by: 5 }), { to: 100 });
  assert.deepEqual(joined({ by: 5 }, { to: 30 }), { to: 30 });
});

test("only what the player can fill is offered", () => {
  const video = { ...music, service: null, isMusic: false };
  assert.deepEqual(viewsOf(music, false), ["lyrics", "queue", "playlists"]);
  assert.deepEqual(viewsOf({ ...music, service: null }, false), ["lyrics", "playlists"]);
  assert.deepEqual(viewsOf(video, false), ["playlists"]);
  // A clip whose lyrics were found is shown as a song.
  assert.deepEqual(viewsOf(video, true), ["lyrics", "playlists"]);
  assert.deepEqual([isVideo(video, false), isVideo(video, true), isVideo({ ...video, song: null }, false)], [true, false, false]);
  // The last played song waits: everything can still be opened.
  assert.deepEqual(viewsOf({ ...music, here: false, service: null }, false), ["lyrics", "queue", "playlists"]);
});

test("the song shows in large without a view, and when the chosen one has nothing to show", () => {
  const offered = viewsOf(music, true);
  assert.equal(shownOf(null, offered, true), null);
  assert.equal(shownOf("lyrics", offered, true), "lyrics");
  assert.equal(shownOf("lyrics", offered, false), null);
  assert.equal(shownOf("queue", offered, false), "queue");
  assert.equal(shownOf("queue", viewsOf({ ...music, service: null }, true), true), null);
});

test("a jump stays inside the song", () => {
  assert.equal(skipTo(music, 0, SKIP_MS), 30_000);
  assert.equal(skipTo({ ...music, position: 4_000 }, 0, -SKIP_MS), 0);
  assert.equal(skipTo({ ...music, position: 55_000 }, 0, SKIP_MS), 60_000);
  assert.equal(skipTo({ ...music, song: { ...song, length: 0 }, position: 55_000 }, 0, SKIP_MS), 65_000);
});

test("what shows in place of the song", () => {
  assert.equal(stageOf(music, "closed", false), null);
  // The other player's song makes way for the playlist that is starting.
  assert.equal(stageOf(music, "opening", false), "starting");
  assert.equal(stageOf(NONE, "failed", false), "failed");
  assert.equal(stageOf({ ...music, ad: true }, "open", false), "ad");
  assert.equal(stageOf({ ...music, here: false }, "closed", true), "resumes");
  assert.equal(stageOf({ ...music, here: false }, "closed", false), "last");
  assert.equal(stageOf(NONE, "closed", false), "nothing");
  assert.equal(isVideo({ ...music, isMusic: false, ad: true }, false), false);
});
