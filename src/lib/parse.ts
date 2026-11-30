import Papa from "papaparse";
import { detectConstraints, detectExperience, detectLanguages, detectWorkday } from "./extract";
import type { Registrant } from "./types";

export const REQUIRED_COLUMNS = ["スタッフNo", "年齢", "性別", "住所", "面接日", "Next Action"];

export interface ParseResult {
  records: Registrant[];
  /** 年齢が読めずに除外した行数 */
  skippedCount: number;
}

/** CSVファイルの中身（バイト列）を文字にする。Googleの書き出しはUTF-8、Excel保存はShift_JISのことがある */
export function decodeCsv(buffer: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer).replace(/^﻿/, "");
  } catch {
    return new TextDecoder("shift_jis").decode(buffer);
  }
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

export function parseRows(rows: Record<string, string>[]): ParseResult {
  const records: Registrant[] = [];
  let skippedCount = 0;
  for (const row of rows) {
    const r = rowToRegistrant(row);
    if (r) records.push(r);
    else if (Object.values(row).some((v) => (v ?? "").trim() !== "")) skippedCount++;
  }
  return { records, skippedCount };
}

export function rowToRegistrant(row: Record<string, string>): Registrant | null {
  const ageText = (row["年齢"] ?? "").trim();
  if (!/^\d+$/.test(ageText)) return null;
  const nextAction = row["Next Action"] ?? "";
  const { pref, city, cityMerged } = splitAddress(row["住所"] ?? "");
  return {
    staffNo: (row["スタッフNo"] ?? "").trim(),
    age: Number(ageText),
    gender: (row["性別"] ?? "").trim() || "不明",
    segment: (row["セグメント"] ?? "").trim() || "未設定",
    pref,
    city,
    cityMerged,
    station: (row["最寄駅"] ?? "").trim(),
    interviewDate: parseDate(row["面接日"] ?? ""),
    workday: detectWorkday(nextAction),
    experience: detectExperience(nextAction),
    constraints: detectConstraints(nextAction),
    languages: detectLanguages(nextAction),
  };
}

/** 「神奈川県 相模原市　中央区」→ 県・区まで・市まで に分ける */
export function splitAddress(raw: string): { pref: string; city: string; cityMerged: string } {
  const parts = raw.trim().split(/[\s　]+/).filter(Boolean);
  if (parts.length === 0) return { pref: "不明", city: "不明", cityMerged: "不明" };
  const pref = parts[0];
  const rest = parts.slice(1);
  if (rest.length === 0) return { pref, city: "不明", cityMerged: "不明" };
  const city = rest.join(" ");
  // 「北葛飾郡 松伏町」は郡だけだとわかりにくいので町まで残す
  const cityMerged = rest[0].endsWith("郡") ? rest.slice(0, 2).join(" ") : rest[0];
  return { pref, city, cityMerged };
}

/** 「2026/10/7」「2026-10-07」の両方に対応 */
export function parseDate(raw: string): Date | null {
  const m = raw.trim().match(/^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}
