// vite build のあとに dist/index.html を調整する。
// - JSは iife（普通のscript）で書き出しているので、type="module" をやめて defer で読み込む
//   （Apps Script のページ内でも確実に動かすため。#root ができてから実行される）
// - ページ内にプログラムを直接書かない（Apps Script が書き換えて壊すため）
import { readFileSync, writeFileSync } from "node:fs";

const file = new URL("../dist/index.html", import.meta.url).pathname;
let html = readFileSync(file, "utf8");

let count = 0;
html = html.replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/g, (_, src) => {
  count++;
  return `<script defer src="${src}"></script>`;
});
if (count !== 1) throw new Error(`JSの読み込みタグが ${count} 個見つかりました（1個のはず）`);
html = html.replace(/<link rel="stylesheet" crossorigin /g, () => '<link rel="stylesheet" ');
if (/<script>(?!<\/script>)/.test(html)) throw new Error("ページ内に直接書かれたプログラムがあります");

writeFileSync(file, html);
console.log("dist/index.html を調整しました");
console.log(html.match(/<(script|link rel="stylesheet")[^>]*>/g).join("\n"));
