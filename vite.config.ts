import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import svgr from "vite-plugin-svgr";

export default defineConfig({
  // `icon.svg?react` imports an SVG file as a React component.
  plugins: [react(), svgr()],
  clearScreen: false,
  // The port is fixed: `devUrl` in tauri.conf.json points to it.
  server: { port: 1430, strictPort: true, watch: { ignored: ["**/src-tauri/**"] } },
  // The only browser is WebView2, which keeps itself up to date.
  // Nothing is inlined: the content security policy allows fonts only as files.
  build: {
    target: "chrome120",
    assetsInlineLimit: 0,
    // The island, and the menu of the tray icon in its own window.
    rolldownOptions: { input: ["index.html", "menu.html"] },
  },
});
