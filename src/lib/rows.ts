import { detectConstraints, detectExperience, detectLanguages, detectNationality, detectWorkday } from "./extract";
import type { Registrant } from "./types";

export const REQUIRED_COLUMNS = ["スタッフNo", "年齢", "性別", "住所", "面接日", "Next Action"];

export interface ParseResult {
  /** 古いLib.gsから届いたデータで、国籍の項目が無いとき true */
  nationalityMissing?: boolean;
  records: Registrant[];
  /** 年齢が読めずに除外した行数 */
  skippedCount: number;
  /** 「スタッフNo＋面接日」が同じで、下の行に置き換えた行数 */
  duplicateCount: number;
}

/**
 * シートには毎週同じ人を貼り足すことがあるので、「スタッフNo＋面接日」が同じ行は1人として扱い、
 * 下にある（＝あとから貼った、新しい）行を採用する。面接日が違えば再登録として別に数える。
 */
export function parseRows(rows: Record<string, string>[]): ParseResult {
  const byKey = new Map<string, Registrant>();
  let skippedCount = 0;
  let duplicateCount = 0;
  rows.forEach((row, i) => {
    const r = rowToRegistrant(row);
    if (!r) {
      if (Object.values(row).some((v) => (v ?? "").trim() !== "")) skippedCount++;
      return;
    }
    // スタッフNoが空の行は突き合わせできないので、行番号で別人扱いにする
    const key = r.staffNo ? `${r.staffNo}|${r.interviewDate ? r.interviewDate.getTime() : ""}` : `row${i}`;
    if (byKey.has(key)) {
      duplicateCount++;
      byKey.delete(key); // 入れ直して、並び順も新しい行の位置にする
    }
    byKey.set(key, r);
  });
  return { records: [...byKey.values()], skippedCount, duplicateCount };
}

/** Sheets APIが返す2次元配列（1行目が見出し）を、CSVと同じ形の行に直す */
export function parseSheetValues(values: string[][]): ParseResult {
  const [header = [], ...body] = values;
  const fields = header.map((h) => (h ?? "").trim());
  const missing = REQUIRED_COLUMNS.filter((c) => !fields.includes(c));
  if (missing.length > 0) {
    throw new Error(`シートに必要な列が見つかりません：${missing.join("、")}。1行目が見出し行になっているか確認してください。`);
  }
  const rows = body.map((cells) => Object.fromEntries(fields.map((f, i) => [f, cells[i] ?? ""])));
  return parseRows(rows);
}

export function rowToRegistrant(row: Record<string, string>): Registrant | null {
  const ageText = (row["年齢"] ?? "").trim();
  if (!/^\d+$/.test(ageText)) return null;
  const nextAction = row["Next Action"] ?? "";
  const { pref, city, cityMerged } = splitAddress(row["住所"] ?? "");
  const nationality = detectNationality(nextAction);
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
    country: nationality?.country ?? null,
    visa: nationality?.visa ?? null,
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

/* ---------- Apps Script ⇄ 画面 の受け渡し ---------- */

/** Apps Scriptからは日付(Date)を直接返せないので、「2026-10-07」の文字にして渡す */
export type TransferRecord = Omit<Registrant, "interviewDate"> & { interviewDate: string | null };

export interface TransferPayload {
  records: TransferRecord[];
  skippedCount: number;
  duplicateCount: number;
}

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** 画面ではスタッフNo・最寄駅は使わないので、渡さない（重複のまとめはこの前に済んでいる） */
export function toTransfer(r: ParseResult): TransferPayload {
  return {
    ...r,
    records: r.records.map((x) => ({
      ...x,
      staffNo: "",
      station: "",
      interviewDate: x.interviewDate ? ymd(x.interviewDate) : null,
    })),
  };
}

export function fromTransfer(p: TransferPayload): ParseResult {
  const nationalityMissing = p.records.length > 0 && !("country" in p.records[0]);
  return {
    ...p,
    nationalityMissing,
    records: p.records.map((x) => ({
      ...x,
      country: x.country ?? null,
      visa: x.visa ?? null,
      interviewDate: parseDate(x.interviewDate ?? ""),
    })),
  };
}
