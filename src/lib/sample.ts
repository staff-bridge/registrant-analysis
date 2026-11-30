import { parseRows } from "./parse";
import type { Registrant } from "./types";

/**
 * 画面を試すための架空データ（実在の人物ではない）。
 * 実データと同じ列名・同じ書き方のNext Actionを作り、本番と同じ読み取り処理を通す。
 */
export function makeSampleRecords(): Registrant[] {
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];

  const addresses = [
    "東京都 世田谷区", "東京都 足立区", "東京都 大田区", "東京都 練馬区", "東京都 八王子市", "東京都 町田市",
    "東京都 中野区", "東京都 江東区", "神奈川県 横浜市　港北区", "神奈川県 川崎市　多摩区", "神奈川県 相模原市　中央区",
    "神奈川県 藤沢市", "埼玉県 さいたま市　浦和区", "埼玉県 川口市", "埼玉県 所沢市", "千葉県 船橋市", "千葉県 松戸市",
    "茨城県 取手市",
  ];
  const months = ["10月", "11月", "12月", "1月～", "即日"];
  const rows: Record<string, string>[] = [];
  for (let i = 0; i < 220; i++) {
    const age = Math.round(18 + Math.pow(rand(), 1.6) * 45);
    const addr = pick(addresses);
    const tokens = [pick(months)];
    const wd = rand();
    tokens.push(wd < 0.6 ? "週5" : wd < 0.85 ? "週3～4" : "週2");
    const ex = rand();
    if (ex < 0.25) tokens.push("未");
    else if (ex < 0.4) tokens.push("半年～");
    else if (ex < 0.6) tokens.push("1年～");
    else if (ex < 0.85) tokens.push("3年～");
    if (age < 23 && rand() < 0.5) tokens.push("学生");
    if (rand() < 0.15) tokens.push("短期");
    if (rand() < 0.2) tokens.push("英語");
    if (rand() < 0.08) tokens.push("中国語");
    if (rand() < 0.1) tokens.push(pick(["中国｜技人国", "中国｜永住者", "台湾｜技人国", "韓国｜留学", "ベトナム｜技人国", "ネパール｜家族滞在"]));
    const tail = [rand() < 0.1 ? "扶養内" : "", rand() < 0.12 ? "Wワーク" : "", rand() < 0.1 ? "土日NG" : "", rand() < 0.08 ? "時短" : ""]
      .filter(Boolean)
      .join("、");
    const month = rand() < 0.45 ? 10 : 11;
    rows.push({
      スタッフNo: String(600000 + i * 37),
      年齢: String(age),
      性別: rand() < 0.78 ? "女" : "男",
      セグメント: addr.startsWith("神奈川") ? "神奈川" : addr.startsWith("埼玉") ? "埼玉" : "東京",
      住所: addr,
      最寄駅: "（サンプル）",
      面接日: `2026/${month}/${1 + Math.floor(rand() * 28)}`,
      "Next Action": `【${tokens.join("、")}】${tail}`,
    });
  }
  return parseRows(rows).records;
}
