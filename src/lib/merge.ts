import { REQUIRED_COLUMNS, parseDate } from "./rows";

/*
 * 読み込んだCSVを、シートにためてあるデータに足す。
 * - 「スタッフNo＋面接日」がシートにすでにある人 → その行をCSVの内容で上書き（ステータスなどが最新になる）
 * - まだいない人 → 下に追加
 * - 列はシートの見出しの順に並べ替えて入れる。CSVにしかない列は無視し、件数だけ知らせる。
 */

export interface MergeResult {
  /** シートに書き戻す全体（1行目が見出し） */
  values: string[][];
  added: number;
  updated: number;
  /** 年齢もスタッフNoも無い空行など、入れなかった行 */
  skipped: number;
  /** CSVにあってシートに無い列名 */
  ignoredColumns: string[];
}

const keyOf = (staffNo: string, date: string) => {
  const d = parseDate(date);
  const no = staffNo.trim();
  if (!no) return null;
  return `${no}|${d ? `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}` : date.trim()}`;
};

export function mergeCsvIntoSheet(sheet: string[][], csv: string[][]): MergeResult {
  const csvHeader = (csv[0] ?? []).map((h) => (h ?? "").trim());
  const missing = REQUIRED_COLUMNS.filter((c) => !csvHeader.includes(c));
  if (missing.length > 0) {
    throw new Error(`CSVに必要な列が見つかりません：${missing.join("、")}。管理表をそのままCSVにしたファイルか確認してください。`);
  }

  // シートが空なら、CSVの見出しをそのまま使う
  const sheetHeader = sheet.length > 0 && sheet[0].some((h) => (h ?? "").trim() !== "")
    ? sheet[0].map((h) => (h ?? "").trim())
    : csvHeader;
  const sheetMissing = REQUIRED_COLUMNS.filter((c) => !sheetHeader.includes(c));
  if (sheetMissing.length > 0) {
    throw new Error(`シートの1行目に必要な見出しがありません：${sheetMissing.join("、")}`);
  }

  const width = sheetHeader.length;
  const body = sheet.slice(1).map((row) => Array.from({ length: width }, (_, i) => row[i] ?? ""));
  const col = (name: string) => sheetHeader.indexOf(name);
  const noCol = col("スタッフNo");
  const dateCol = col("面接日");
  const ageCol = col("年齢");

  const index = new Map<string, number>();
  body.forEach((row, i) => {
    const k = keyOf(row[noCol], row[dateCol]);
    if (k) index.set(k, i);
  });

  const csvCol = sheetHeader.map((h) => csvHeader.indexOf(h));
  const ignoredColumns = csvHeader.filter((h) => h && !sheetHeader.includes(h));

  let added = 0;
  let updated = 0;
  let skipped = 0;
  for (const raw of csv.slice(1)) {
    const row = csvCol.map((ci) => (ci >= 0 ? (raw[ci] ?? "") : ""));
    if (!row[noCol].trim() && !/^\d+$/.test(row[ageCol].trim())) {
      if (row.some((v) => v.trim() !== "")) skipped++;
      continue;
    }
    const k = keyOf(row[noCol], row[dateCol]);
    const at = k ? index.get(k) : undefined;
    if (at !== undefined) {
      // CSVに無い列（シートで手入力したメモ列など）は消さずに残す
      body[at] = body[at].map((old, i) => (csvCol[i] >= 0 ? row[i] : old));
      updated++;
    } else {
      body.push(row);
      if (k) index.set(k, body.length - 1);
      added++;
    }
  }

  return { values: [sheetHeader, ...body], added, updated, skipped, ignoredColumns };
}
