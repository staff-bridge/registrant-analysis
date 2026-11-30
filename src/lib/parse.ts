import Papa from "papaparse";
import { REQUIRED_COLUMNS, parseRows } from "./rows";
import type { ParseResult } from "./rows";

export * from "./rows";

/** CSVファイルの中身（バイト列）を文字にする。Googleの書き出しはUTF-8、Excel保存はShift_JISのことがある */
export function decodeCsv(buffer: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer).replace(/^﻿/, "");
  } catch {
    return new TextDecoder("shift_jis").decode(buffer);
  }
}

/** CSVをそのままの2次元配列にする（シートに足すとき用。1行目が見出し） */
export function csvTextToGrid(text: string): string[][] {
  return Papa.parse<string[]>(text, { skipEmptyLines: "greedy" }).data;
}

export function parseCsvText(text: string): ParseResult {
  const parsed = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: (h) => h.trim(),
  });
  const fields = parsed.meta.fields ?? [];
  const missing = REQUIRED_COLUMNS.filter((c) => !fields.includes(c));
  if (missing.length > 0) {
    throw new Error(`必要な列が見つかりません：${missing.join("、")}。1行目が見出し行になっているか確認してください。`);
  }
  return parseRows(parsed.data);
}
