/**
 * 読み込むGoogleスプレッドシート「登録分析｜データ」のID（URLの /d/ と /edit の間）。
 * シートは staff-b.com のアカウントにだけ共有されているので、IDが見えても社外の人は読めない。
 */
export const SHEET_ID = "1Qt3g58Vofa2iLPTUm-upB2q2Ff4GRh7cKbqc5QBl0qQ";

/** 読み込む範囲。シート名を書かないと一番左のシートを読む。列が増えても大丈夫なようにAZ列まで */
export const SHEET_RANGE = "A:AZ";

/**
 * Google Cloud で作った「OAuth クライアント ID」。秘密の値ではない（ページに埋め込んで使うもの）。
 * 空のあいだは「Googleで読み込む」ボタンを出さず、CSVの読み込みだけ使える。
 */
export const GOOGLE_CLIENT_ID = "";
