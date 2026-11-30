import type { Constraint, Experience, Workday } from "./types";

/** 【】の中身をすべて取り出して、「、」や「｜」で区切った単語の一覧にする */
export function bracketTokens(text: string): string[] {
  const tokens: string[] = [];
  for (const m of text.matchAll(/【([^】]*)】/g)) {
    for (const t of m[1].split(/[、,，｜|/／\s　]+/)) {
      const trimmed = t.trim();
      if (trimmed) tokens.push(trimmed);
    }
  }
  return tokens;
}

/**
 * 販売経験。【】内の「未」「半年～」「1年～」「3年～」「2年弱」などから判定。
 * 書いていなければ null（未記入）。
 */
export function detectExperience(text: string): Experience | null {
  const tokens = bracketTokens(text);
  if (tokens.some((t) => t === "未" || t.startsWith("未経験")) || text.includes("未経験")) {
    return "未経験";
  }
  let best: Experience | null = null;
  const rank = (e: Experience) => ["未経験", "1年未満", "1年以上", "3年以上"].indexOf(e);
  for (const t of tokens) {
    // 「2027年1月～」のような開始時期は経験年数ではない
    if (t.includes("月") && !/[ヶかケカ箇]月/.test(t)) continue;
    let e: Experience | null = null;
    // 「3年～」「経験者：3年～」「古着屋3年～」「2年弱」など
    const years = t.match(/(\d+(?:\.\d+)?)\s*年\s*([～〜~\-以弱強半]|$)/);
    if (years) {
      const n = Number(years[1]);
      e = n >= 3 ? "3年以上" : n >= 1 ? "1年以上" : "1年未満";
    } else if (/(^|[：:])半年/.test(t) || /(^|[：:])\d+\s*[ヶかケカ箇]月/.test(t)) {
      e = "1年未満";
    }
    if (e && (best === null || rank(e) > rank(best))) best = e;
  }
  return best;
}

const WORKDAY_RE = /週\s*([1-7１-７])(?:\s*日)?(?:\s*[〜~～\-－]\s*([1-7１-７]))?/g;

const toHalf = (s: string) => String.fromCharCode(s.charCodeAt(0) >= 0xff10 ? s.charCodeAt(0) - 0xfee0 : s.charCodeAt(0));

/**
 * 勤務希望日数。「週3～4」のような幅は大きいほうの数字で分類する。
 * 【】内を優先し、無ければ本文全体から探す。
 */
export function detectWorkday(text: string): Workday | null {
  const inBracket = [...text.matchAll(/【([^】]*)】/g)].map((m) => m[1]).join(" ");
  const max = maxWorkdayDigit(inBracket) || maxWorkdayDigit(text);
  if (!max) return null;
  if (max >= 5) return "週5";
  if (max >= 3) return "週3〜4";
  return "週1〜2";
}

function maxWorkdayDigit(text: string): number {
  let max = 0;
  for (const m of text.matchAll(WORKDAY_RE)) {
    max = Math.max(max, Number(toHalf(m[1])), m[2] ? Number(toHalf(m[2])) : 0);
  }
  return max;
}

const CONSTRAINT_RULES: [Constraint, RegExp][] = [
  ["学生", /学生|高校生|大学生|専門学生|留学/],
  ["扶養", /扶養/],
  ["Wワーク", /[WＷ]ワーク|ダブルワーク|掛け?持ち/],
  [
    "土日制限",
    /土・?日・?(祝日?)?\s*(NG|ＮＧ|不可|休|[×✕])|日・?祝日?\s*(NG|ＮＧ|不可|[×✕])|[土日]曜日?\s*(NG|ＮＧ|不可|休み|[×✕])|(^|[^0-9０-９土日月火水木金])[土日]\s*[×✕]|平日のみ/,
  ],
  ["時短", /時短|\d+\s*時(\s*\d+\s*分?)?\s*(まで|以降|から)|時間(制限|指定)/],
  ["短期", /短期/],
];

/**
 * 求人側の条件（「ラルフローレン応募（時短）」「ラルフ時短枠」）は本人の制約ではないので、
 * 判定の前に取り除く。
 */
const JOB_SIDE_RE = /[（(]\s*時短\s*[）)]|時短枠/g;

/** 勤務条件の制約。Next Action全体からキーワードで拾う（複数該当あり） */
export function detectConstraints(text: string): Constraint[] {
  const own = text.replace(JOB_SIDE_RE, "");
  return CONSTRAINT_RULES.filter(([, re]) => re.test(own)).map(([c]) => c);
}

const LANGUAGE_RE =
  /(英|中国|韓国|台湾|広東|北京|フランス|仏|イタリア|スペイン|ドイツ|ポルトガル|タイ|ベトナム|タガログ|ネパール|ヒンディー|ロシア|インドネシア|アラビア|モンゴル|ミャンマー)語/g;

const LANGUAGE_ALIAS: Record<string, string> = { 台湾: "中国語", 北京: "中国語", 広東: "中国語", 仏: "フランス語" };

/** 話せる言語。【】内の「英語」「中国語」などから拾う（台湾語・広東語は中国語にまとめる） */
export function detectLanguages(text: string): string[] {
  const inBracket = [...text.matchAll(/【([^】]*)】/g)].map((m) => m[1]).join(" ");
  const found = new Set<string>();
  for (const m of inBracket.matchAll(LANGUAGE_RE)) {
    found.add(LANGUAGE_ALIAS[m[1]] ?? `${m[1]}語`);
  }
  return [...found];
}

/* ---------- 国籍・在留資格 ---------- */

/** 在留資格の書き方の揺れをそろえる（左が表示名） */
const VISA_RULES: [string, RegExp][] = [
  ["技人国", /技人国|技術・?人文知識|人文知識/],
  ["永住者", /永住/],
  ["定住者", /定住/],
  ["日本人配偶者", /配偶者/],
  ["留学", /留学/],
  ["ワーホリ", /ワーホリ|ワーキング・?ホリデー/],
  ["家族滞在", /家族滞在/],
  ["特定技能", /特定技能/],
  ["特定活動", /特定活動/],
  ["経営・管理", /経営・?管理/],
];

const COUNTRY_ALIAS: Record<string, string> = {
  中華人民共和国: "中国",
  米国: "アメリカ",
  英国: "イギリス",
  大韓民国: "韓国",
  比: "フィリピン",
};
const KANJI_COUNTRIES = ["中国", "台湾", "韓国", "香港", "米国", "英国", "北朝鮮", "大韓民国", "中華人民共和国"];

function asCountry(part: string): string | null {
  // 「2年～中国」のように前に別の情報がくっついていることがあるので、～ より後ろだけを見る
  const p = part.replace(/^.*[～〜~]/, "").trim();
  if (!p || p.endsWith("語")) return null;
  const kanji = KANJI_COUNTRIES.find((c) => p === c || p.endsWith(c));
  if (kanji) return COUNTRY_ALIAS[kanji] ?? kanji;
  // カタカナだけの語（タイ・ネパール・アルジェリアなど）は国名とみなす
  if (/^[ァ-ヶー・]{2,}$/.test(p)) return COUNTRY_ALIAS[p] ?? p;
  return null;
}

export interface Nationality {
  /** 国名。外国籍だが国がわからないときは「不明」 */
  country: string;
  visa: string | null;
}

/**
 * 外国籍かどうか。【】内の「中国｜技人国」「台湾｜永住者」「アルジェリア｜英語」のような
 * 「国名｜在留資格（または言語）」の書き方から読む。記載が無い人は null（日本国籍とは限らない）。
 * 「元中国籍」のような帰化の記載は外国籍に数えない。
 */
export function detectNationality(text: string): Nationality | null {
  let country: string | null = null;
  let visa: string | null = null;
  for (const m of text.matchAll(/【([^】]*)】/g)) {
    for (const seg of m[1].split(/[、,，]/)) {
      if (!/[｜|]/.test(seg)) continue;
      for (const part of seg.split(/[｜|]/)) {
        const v = VISA_RULES.find(([, re]) => re.test(part));
        if (v) visa ??= v[0];
        else country ??= asCountry(part);
      }
    }
  }
  if (country || visa) return { country: country ?? "不明", visa };
  // 【】の外でも、在留資格やビザの記載があれば外国籍（国は不明）とする
  const own = text.replace(/元.{1,8}籍/g, "");
  const v = VISA_RULES.find(([name, re]) => name !== "日本人配偶者" && re.test(own));
  if (v) return { country: "不明", visa: v[0] };
  if (/ビザ|在留カード|外国籍/.test(own)) return { country: "不明", visa: null };
  return null;
}
