import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/** 公開先。Apps Script のページから読み込めるよう、JS・CSSはこの絶対URLで参照する */
const PUBLIC_URL = "https://staff-bridge.github.io/registrant-analysis/";

export default defineConfig(({ command }) => ({
  plugins: [react()],
  base: command === "build" ? PUBLIC_URL : "/",
  build: {
    // Apps Script はページ内に直接書いたプログラムを書き換えて壊すことがあるので、
    // JS・CSSは別ファイルのまま GitHub Pages から読み込ませる（scripts/postbuild.mjs で読み込み方を調整）
    modulePreload: false,
    cssCodeSplit: false,
    rollupOptions: { output: { format: "iife", inlineDynamicImports: true } },
  },
}));
