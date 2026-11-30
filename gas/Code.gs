/**
 * 登録者傾向レポート（Apps Script）
 *
 * - ページ（見た目）は GitHub Pages に置いた index.html を取ってきて表示する。
 *   画面の修正は GitHub 側で公開すれば、ここを触らなくても反映される。
 * - グラフ用のデータは、このスクリプトの持ち主の権限でシートを読み、氏名や Next Action の本文を
 *   取り除いた集計用の項目（Lib.gs の RA.buildPayload）だけを画面に渡す。
 * - CSVの追加（シートへの書き込み）は、シートの編集権限がある人だけができる。
 *
 * デプロイ設定：「次のユーザーとして実行：自分」「アクセスできるユーザー：株式会社スタッフブリッジ 内の全員」
 * Lib.gs は `npm run build:gas` で作る自動生成ファイル。手で直さない。
 */

var SHEET_ID = "1Qt3g58Vofa2iLPTUm-upB2q2Ff4GRh7cKbqc5QBl0qQ";
var PAGE_URL = "https://staff-bridge.github.io/registrant-analysis/";
var LOG_SHEET_NAME = "取込履歴";

function doGet() {
  var res = UrlFetchApp.fetch(PAGE_URL + "?v=" + Date.now(), { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) {
    return HtmlService.createHtmlOutput(
      "<p>ページを読み込めませんでした（" + res.getResponseCode() + "）。少し待ってから開き直してください。</p>"
    );
  }
  return HtmlService.createHtmlOutput(res.getContentText("UTF-8"))
    .setTitle("登録者傾向レポート")
    .addMetaTag("viewport", "width=device-width, initial-scale=1");
}

/** 画面から呼ばれる：グラフ用のデータ（氏名なし）と、CSVを追加できる人かどうか */
function getData() {
  var payload = RA.buildPayload(dataSheet_().getDataRange().getDisplayValues());
  payload.canUpload = canUpload_();
  return payload;
}

/** 画面から呼ばれる：CSVの中身（1行目が見出しの2次元配列）をシートに足す */
function uploadCsv(csvValues, fileName) {
  if (!canUpload_()) {
    throw new Error("CSVを追加できるのは、シートの編集権限がある人だけです。");
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var sheet = dataSheet_();
    var result = RA.mergeCsvIntoSheet(sheet.getDataRange().getDisplayValues(), csvValues);
    var values = result.values.map(function (row) {
      // 「=」で始まる文字が数式として動かないように、先頭に ' を付けて文字のまま入れる
      return row.map(function (v) {
        return typeof v === "string" && v.charAt(0) === "=" ? "'" + v : v;
      });
    });
    var rows = values.length;
    var cols = values[0].length;
    if (sheet.getMaxColumns() < cols) sheet.insertColumnsAfter(sheet.getMaxColumns(), cols - sheet.getMaxColumns());
    if (sheet.getMaxRows() < rows) sheet.insertRowsAfter(sheet.getMaxRows(), rows - sheet.getMaxRows());
    sheet.getRange(1, 1, rows, cols).setValues(values);
    log_(fileName, result);
    return { added: result.added, updated: result.updated, skipped: result.skipped, ignoredColumns: result.ignoredColumns };
  } finally {
    lock.releaseLock();
  }
}

/** データのシート（URLの gid=0 のシート。無ければ一番左） */
function dataSheet_() {
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var sheets = ss.getSheets();
  for (var i = 0; i < sheets.length; i++) {
    if (sheets[i].getSheetId() === 0) return sheets[i];
  }
  return sheets[0];
}

/** シートの編集権限（持ち主・編集者として個別に追加された人）がある人か */
function canUpload_() {
  var me = Session.getActiveUser().getEmail();
  if (!me) return false;
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var emails = ss.getEditors().map(function (u) { return u.getEmail(); });
  var owner = ss.getOwner();
  if (owner) emails.push(owner.getEmail());
  return emails.indexOf(me) >= 0;
}

/** いつ・誰が・どのファイルを入れたかを「取込履歴」シートに残す */
function log_(fileName, result) {
  var ss = SpreadsheetApp.openById(SHEET_ID);
  var log = ss.getSheetByName(LOG_SHEET_NAME);
  if (!log) {
    log = ss.insertSheet(LOG_SHEET_NAME, ss.getSheets().length);
    log.appendRow(["日時", "取り込んだ人", "ファイル名", "追加", "更新", "読めなかった行"]);
  }
  log.appendRow([new Date(), Session.getActiveUser().getEmail(), fileName, result.added, result.updated, result.skipped]);
}
