import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  // The port is fixed: `devUrl` in tauri.conf.json points to it.
  server: { port: 1430, strictPort: true, watch: { ignored: ["**/src-tauri/**"] } },
  // The only browser is WebView2, which keeps itself up to date.
  build: { target: "chrome120" },
});
