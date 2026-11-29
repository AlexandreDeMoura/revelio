// Both hosts build the same App and styles. Each entry connects it to its own host.
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const local = (file: string) => fileURLToPath(new URL(file, import.meta.url));
export default defineConfig(({ mode }) => {
  const browser = mode === "browser";
  return {
    root: local("webview"),
    plugins: [react()],
    build: {
      outDir: local(browser ? "../../dist/browser" : "dist/webview"),
      emptyOutDir: true,
      sourcemap: !browser,
      rolldownOptions: {
        input: local(browser ? "webview/src/browser.tsx" : "webview/src/main.tsx"),
        output: {
          entryFileNames: "webview.js",
          assetFileNames: "webview[extname]",
          codeSplitting: false,
        },
      },
    },
  };
});
