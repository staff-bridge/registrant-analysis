/*
 * Apps Script（サーバー側）で動かす部分。`npm run build:gas` で gas/Lib.gs に書き出す。
 * シートの生データ（氏名・Next Actionの本文など）はここで集計用の項目に変換し、
 * 画面（社内の閲覧者のブラウザ）には変換後の項目だけを渡す。
 */
import { parseSheetValues, toTransfer } from "../lib/rows";
import type { TransferPayload } from "../lib/rows";

export { mergeCsvIntoSheet } from "../lib/merge";

export function buildPayload(values: string[][]): TransferPayload {
  return toTransfer(parseSheetValues(values));
}
