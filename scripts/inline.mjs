// vite build のあと、dist/index.html に JS と CSS を直接埋め込んで1ファイルにする。
// Apps Script は index.html だけを取ってきて表示するので、別ファイルを参照できないため。
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dist = new URL("../dist/", import.meta.url).pathname;
let html = readFileSync(join(dist, "index.html"), "utf8");

html = html.replace(/<link rel="stylesheet"[^>]*href="\.\/(assets\/[^"]+\.css)"[^>]*>/g, (_, p) => {
  const css = readFileSync(join(dist, p), "utf8");
  return `<style>${css.replace(/<\/style/gi, () => "<\\/style")}</style>`;
});

let js = "";
html = html.replace(/<script[^>]*src="\.\/(assets\/[^"]+\.js)"[^>]*><\/script>\s*/g, (_, p) => {
  js += readFileSync(join(dist, p), "utf8");
  return "";
});
if (!js) throw new Error("dist/index.html にJSが見つかりません");
// 普通のscriptとして body の最後に置く（#root ができてから動くように）
// 置き換え文字列に $' などが入っていると特別扱いされるので、関数で返す
const inlineScript = `<script>${js.replace(/<\/script/gi, () => "<\\/script")}</script>\n</body>`;
html = html.replace("</body>", () => inlineScript);

if (/(src|href)="\.\/assets\//.test(html)) throw new Error("埋め込めなかったファイルがあります");
writeFileSync(join(dist, "index.html"), html);
rmSync(join(dist, "assets"), { recursive: true, force: true });
console.log(`dist/index.html を1ファイルにしました（${Math.round(html.length / 1024)}KB）`);
