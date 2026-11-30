import { defineConfig } from "vite";

/** Apps Script用：読み取りルールを1つのスクリプト（グローバル変数 RA）にまとめて gas/Lib.gs に出す */
export default defineConfig({
  build: {
    outDir: "gas",
    emptyOutDir: false,
    minify: false,
    target: "es2020",
    lib: {
      entry: "src/server/lib.ts",
      name: "RA",
      formats: ["iife"],
      fileName: () => "Lib.gs",
    },
  },
});
