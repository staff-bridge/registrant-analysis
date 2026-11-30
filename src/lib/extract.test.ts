import { describe, expect, it } from "vitest";
import { detectConstraints, detectExperience, detectLanguages, detectWorkday } from "./extract";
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
