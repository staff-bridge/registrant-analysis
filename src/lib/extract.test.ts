import { describe, expect, it } from "vitest";
import { detectConstraints, detectExperience, detectLanguages, detectNationality, detectWorkday } from "./extract";
import { parseCsvText, parseSheetValues, splitAddress } from "./parse";

describe("detectExperience（販売経験）", () => {
  it.each([
    ["【11月～、半年～、週5、中国語】", "1年未満"],
    ["【1月～、3年～、週5※月20日程度】　フリー", "3年以上"],
    ["★【11月、週5、1年～】3月まで", "1年以上"],
    ["★【1月中旬、週5、2年弱】", "1年以上"],
    ["?【FA、即日、週5、未、社員】", "未経験"],
    ["【週5】【長期】【3年～】キャリア手当", "3年以上"],
    ["【4月、週5、未経験】", "未経験"],
    ["【12月～、経験者：3年～、週5】", "3年以上"],
    ["【1月～、古着屋3年～、週3～4】", "3年以上"],
    ["【10月～、週5】", null],
    ["再応募", null],
    // 【】の外の「2027年4月大学入学」は経験年数ではない
    ["【11月、週5、英語】2027年4月大学入学", null],
  ])("%s → %s", (text, expected) => {
    expect(detectExperience(text)).toBe(expected);
  });
});

describe("detectWorkday（勤務日数）", () => {
  it.each([
    ["【11月～、半年～、週5、中国語】", "週5"],
    ["【12月～、週3～4｜韓国｜留学、韓国語】", "週3〜4"],
    ["★【10月、週2】＊実弾中！", "週1〜2"],
    ["【10月～、週2～3】", "週3〜4"],
    ["★【12月、1月、週5日】", "週5"],
    ["【10月～、1年～、週5→週3～4】", "週5"],
    ["再応募", null],
  ])("%s → %s", (text, expected) => {
    expect(detectWorkday(text)).toBe(expected);
  });
});

describe("detectConstraints（勤務条件）", () => {
  it("扶養・短期・学生を拾う", () => {
    expect(detectConstraints("★【12月、週5、短期、英語】扶養内")).toEqual(["扶養", "短期"]);
    expect(detectConstraints("★【11月～、週5、学生、英語】★　高校生")).toEqual(["学生"]);
  });
  it("土日・時間の制約を拾う", () => {
    expect(detectConstraints("フリー応募、時短、日・祝NG")).toEqual(["土日制限", "時短"]);
    expect(detectConstraints("20時までの営業時間希望")).toEqual(["時短"]);
    expect(detectConstraints("Wワーク フリー応募")).toEqual(["Wワーク"]);
  });
  it("書き方の揺れ", () => {
    expect(detectConstraints("【1月、週3～4日、時短、土日祝日不可】")).toEqual(["土日制限", "時短"]);
    expect(detectConstraints("ティファニー応募、時短・日×＞")).toEqual(["土日制限", "時短"]);
    expect(detectConstraints("16時45までの時短")).toEqual(["時短"]);
  });
  it("「金曜日休み」「1日×」は土日制限にしない", () => {
    expect(detectConstraints("金曜日休み")).toEqual([]);
    expect(detectConstraints("2月1日×")).toEqual([]);
  });
  it("求人側の（時短）・時短枠は本人の制約にしない", () => {
    expect(detectConstraints("ラルフローレン応募（時短）")).toEqual([]);
    expect(detectConstraints("ラルフ時短枠応募")).toEqual([]);
    expect(detectConstraints("フリー応募、時短、日・祝NG＞ラルフ時短枠")).toEqual(["土日制限", "時短"]);
  });
});

describe("detectLanguages（語学）", () => {
  it("【】内の言語を拾い、台湾語は中国語にまとめる", () => {
    expect(detectLanguages("【11月～、週5、台湾｜永住者、台湾語、中国語】")).toEqual(["中国語"]);
    expect(detectLanguages("【12月、週5、短期、英語、ネパール語、ヒンディー語】")).toEqual([
      "英語",
      "ネパール語",
      "ヒンディー語",
    ]);
    expect(detectLanguages("英語できます")).toEqual([]);
  });
});

describe("splitAddress（住所）", () => {
  it("県・区まで・市までに分ける", () => {
    expect(splitAddress("神奈川県 相模原市　中央区")).toEqual({
      pref: "神奈川県",
      city: "相模原市 中央区",
      cityMerged: "相模原市",
    });
    expect(splitAddress("埼玉県 北葛飾郡　松伏町").cityMerged).toBe("北葛飾郡 松伏町");
    expect(splitAddress("東京都 足立区").city).toBe("足立区");
  });
});

describe("parseCsvText", () => {
  const header =
    "営業担当,ステータス,オフィス,チーム,スタッフNo,スタッフ,年齢,性別,セグメント,住所,最寄駅,面接日,Next Action";
  it("氏名を持たないレコードにする", () => {
    const csv = `${header}\n,紹介OK,LX,CP,100001,山田 花子,28,女,東京,東京都 足立区,六町,2026/11/16,"【1月～、3年～、週5】\nフリー"`;
    const { records } = parseCsvText(csv);
    expect(records).toHaveLength(1);
    expect(JSON.stringify(records[0])).not.toContain("山田");
    expect(records[0].experience).toBe("3年以上");
    expect(records[0].interviewDate?.getMonth()).toBe(10);
  });
  it("年齢が無い行は除外して数える", () => {
    const csv = `${header}\n,,,,100002,x,,女,東京,東京都 足立区,,2026/11/16,`;
    expect(parseCsvText(csv)).toMatchObject({ records: [], skippedCount: 1 });
  });
  it("スタッフNo＋面接日が同じ行は、下の行を採用して1人にする", () => {
    const csv = [
      header,
      `,,,,100001,x,28,女,東京,東京都 足立区,,2026/11/16,【週3～4】`,
      `,,,,100002,x,30,女,東京,東京都 足立区,,2026/11/16,【週5】`,
      `,,,,100001,x,28,女,東京,東京都 足立区,,2026/11/16,【週5、3年～】`,
      // 面接日が違う＝再登録は別に数える
      `,,,,100001,x,29,女,東京,東京都 足立区,,2027/5/1,【週5】`,
    ].join("\n");
    const { records, duplicateCount } = parseCsvText(csv);
    expect(duplicateCount).toBe(1);
    expect(records.map((r) => [r.staffNo, r.workday])).toEqual([
      ["100002", "週5"],
      ["100001", "週5"],
      ["100001", "週5"],
    ]);
    expect(records[1].experience).toBe("3年以上");
  });
  it("Sheets APIの2次元配列も読める（短い行は空欄で埋める）", () => {
    const { records } = parseSheetValues([
      ["スタッフNo", "スタッフ", "年齢", "性別", "住所", "面接日", "Next Action"],
      ["100003", "x", "22", "男", "埼玉県 川口市", "2026/10/1"],
    ]);
    expect(records[0]).toMatchObject({ staffNo: "100003", age: 22, workday: null });
  });
  it("必要な列が無いとエラー", () => {
    expect(() => parseCsvText("a,b\n1,2")).toThrow(/必要な列/);
  });
});

describe("detectNationality（外国籍）", () => {
  it.each([
    ["【12月～、週5、1年～、台湾｜技人国、中国語、英語】", { country: "台湾", visa: "技人国" }],
    ["再応募【11月～、週5、中国｜永住者】", { country: "中国", visa: "永住者" }],
    ["【12月～、週3～4｜韓国｜留学、韓国語】", { country: "韓国", visa: "留学" }],
    ["【10月～、2年～中国｜技人国、中国語】", { country: "中国", visa: "技人国" }],
    ["【10月～、週2～3、タイ｜日本人配偶者】", { country: "タイ", visa: "日本人配偶者" }],
    ["【11月、週5、台湾｜ワーホリ、中国語】", { country: "台湾", visa: "ワーホリ" }],
    ["【12月～、週5、アルジェリア｜英語】", { country: "アルジェリア", visa: null }],
    ["【12月、週5、1年～】ビザ切れ", { country: "不明", visa: null }],
  ])("%s", (text, expected) => {
    expect(detectNationality(text)).toEqual(expected);
  });
  it("記載なし・帰化（元中国籍）・言語だけは外国籍にしない", () => {
    expect(detectNationality("【10月～、週5】")).toBeNull();
    expect(detectNationality("【11月～、半年～、週5、中国語】　友人紹介、元中国籍")).toBeNull();
    expect(detectNationality("【12月、週5、英語、中国語】")).toBeNull();
    expect(detectNationality("【1月～、週3～4｜週4】")).toBeNull();
  });
});

describe("toTransfer（画面に渡すデータ）", () => {
  it("スタッフNo・最寄駅は渡さず、国籍は渡す", async () => {
    const { toTransfer } = await import("./rows");
    const { records } = parseSheetValues([
      ["スタッフNo", "スタッフ", "年齢", "性別", "住所", "最寄駅", "面接日", "Next Action"],
      ["100005", "山田 花子", "30", "女", "東京都 北区", "王子駅", "2026/10/1", "【週5、中国｜永住者】"],
    ]);
    const t = toTransfer({ records, skippedCount: 0, duplicateCount: 0 });
    expect(t.records[0]).toMatchObject({ staffNo: "", station: "", country: "中国", visa: "永住者" });
    expect(JSON.stringify(t)).not.toContain("山田");
  });
});
