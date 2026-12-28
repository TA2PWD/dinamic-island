import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { islandVariables } from "../assets/theme/island.ts";
import { turnOffBrowserDefaults } from "../browserDefaults.ts";
import { chooseLanguage, setLanguage } from "../i18n/index.ts";
import { loadSettings, loadWindowsLanguage } from "../settings.ts";
import { Menu } from "./Menu.tsx";
import { startOpening, startTray } from "./store.ts";
import "../assets/theme/index.css";
import "../assets/styles/base.css";
import "../assets/styles/ui.css";
import "../assets/styles/menu.css";

if (import.meta.env.PROD) turnOffBrowserDefaults();

for (const [name, value] of Object.entries(islandVariables())) document.documentElement.style.setProperty(name, value);

// As in ../main.tsx: drawn without the fonts, the texts would change a moment later.
const fonts = document.fonts.load('400 12px "Geist Variable"', "aş").catch(console.error);
const [settings, windowsLanguage] = await Promise.all([loadSettings(), loadWindowsLanguage(), startTray(), startOpening(), fonts]);
setLanguage(chooseLanguage(settings.language, windowsLanguage));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Menu settings={settings} windowsLanguage={windowsLanguage} />
  </StrictMode>,
);
