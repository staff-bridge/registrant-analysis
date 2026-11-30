import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  base: "./",
  build: {
    // Apps Script のページに丸ごと埋め込めるよう、JSを1本・CSSを1本にする（scripts/inline.mjs で index.html に入れる）
    modulePreload: false,
    cssCodeSplit: false,
    assetsInlineLimit: 100_000_000,
    rollupOptions: { output: { format: "iife", inlineDynamicImports: true } },
  },
});
