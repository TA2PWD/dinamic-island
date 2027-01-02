import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { islandVariables } from "./assets/theme/island.ts";
import { startBatteries } from "./batteries/store.ts";
import { turnOffBrowserDefaults } from "./browserDefaults.ts";
import { startCalendar } from "./calendar/store.ts";
import { startClaude } from "./claude/store.ts";
import { startClipboard } from "./clipboard/store.ts";
import { startGithub } from "./github/store.ts";
import { startGoogle } from "./google/store.ts";
import { chooseLanguage, setLanguage } from "./i18n/index.ts";
import { loadStatus } from "./island/useStatus.ts";
import { startMusic, startSpotify, startYouTube } from "./music/store.ts";
import { loadSettings, loadWindowsLanguage } from "./settings.ts";
import { startNotes } from "./notes/store.ts";
import { startRepos } from "./repos/store.ts";
import { startSearch } from "./search/store.ts";
import { startShelf } from "./shelf/store.ts";
import { startSound } from "./sound/store.ts";
import { startSystem } from "./system/store.ts";
import { startTailscale } from "./tailscale/store.ts";
import { startTimers } from "./timers/store.ts";
import { startTools } from "./tools/store.ts";
import { mark, markFrames, startTrace } from "./trace.ts";
import { startWeather } from "./weather/store.ts";
import "./assets/theme/index.css";
import "./assets/styles/index.css";

mark("boot");
if (import.meta.env.PROD) turnOffBrowserDefaults();
window.addEventListener("focus", () => mark("focus"));
window.addEventListener("blur", () => mark("blur"));

for (const [name, value] of Object.entries(islandVariables())) document.documentElement.style.setProperty(name, value);

// The fonts too: drawn without them, the closed island would change its text and width a moment later.
// The two files, Latin and Latin Extended, are asked for by a letter of each. Without them it draws all the same.
const fonts = document.fonts.load('400 12px "Geist Variable"', "aş").catch(console.error);
const [settings, start, windowsLanguage] = await Promise.all([
  loadSettings(),
  loadStatus(),
  loadWindowsLanguage(),
  startTrace(),
  startTimers(),
  startWeather(),
  startMusic(),
  startBatteries(),
  startSpotify(),
  startYouTube(),
  startCalendar(),
  startGithub(),
  startRepos(),
  startGoogle(),
  startClaude(),
  startClipboard(),
  startNotes(),
  startShelf(),
  startSearch(),
  startSystem(),
  startSound(),
  startTailscale(),
  startTools(),
  fonts,
]);
// Before the first drawing, so that it is not in another language for a moment.
setLanguage(chooseLanguage(settings.language, windowsLanguage));
mark("settings");
// Frames while nothing moves, to compare with the frames of an animation.
setTimeout(() => markFrames("frames-still", "", 800), 3000);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App settings={settings} start={start} windowsLanguage={windowsLanguage} />
  </StrictMode>,
);
