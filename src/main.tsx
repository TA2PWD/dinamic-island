import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { islandVariables } from "./assets/theme/island.ts";
import { turnOffBrowserDefaults } from "./browserDefaults.ts";
import { Island } from "./island/Island.tsx";
import { loadSettings } from "./settings.ts";
import { mark, markFrames, startTrace } from "./trace.ts";
import "./assets/theme/index.css";
import "./assets/styles/index.css";

mark("boot");
if (import.meta.env.PROD) turnOffBrowserDefaults();
window.addEventListener("focus", () => mark("focus"));
window.addEventListener("blur", () => mark("blur"));

for (const [name, value] of Object.entries(islandVariables())) document.documentElement.style.setProperty(name, value);

const [settings] = await Promise.all([loadSettings(), startTrace()]);
mark("settings");
// Frames while nothing moves, to compare with the frames of an animation.
setTimeout(() => markFrames("frames-still", "", 800), 3000);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Island settings={settings} />
  </StrictMode>,
);
