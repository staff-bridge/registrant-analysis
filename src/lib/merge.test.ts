import { describe, expect, it } from "vitest";
import { mergeCsvIntoSheet } from "./merge";

const H = ["スタッフNo", "スタッフ", "年齢", "性別", "住所", "面接日", "派遣ステータス", "Next Action"];

describe("mergeCsvIntoSheet", () => {
  const sheet = [
    [...H, "メモ"],
    ["100001", "a", "28", "女", "東京都 足立区", "2026/10/7", "1.引当中", "【週5】", "手書きメモ"],
    ["100002", "b", "30", "男", "東京都 北区", "2026/10/9", "", "【週3】", ""],
  ];

  it("いる人は上書き、いない人は下に追加。シートにしか無い列は残す", () => {
    const csv = [
      H,
      // 日付の書き方が違っても同じ人
      ["100001", "a", "28", "女", "東京都 足立区", "2026-10-07", "5.成約", "【週5】"],
      ["100003", "c", "22", "女", "埼玉県 川口市", "2026/11/1", "", "【週2】"],
    ];
    const r = mergeCsvIntoSheet(sheet, csv);
    expect(r).toMatchObject({ added: 1, updated: 1, skipped: 0, ignoredColumns: [] });
    expect(r.values[1]).toEqual(["100001", "a", "28", "女", "東京都 足立区", "2026-10-07", "5.成約", "【週5】", "手書きメモ"]);
    expect(r.values[3][0]).toBe("100003");
    expect(r.values[3][8]).toBe("");
  });

  it("面接日が違えば再登録として追加", () => {
    const csv = [H, ["100001", "a", "29", "女", "東京都 足立区", "2027/5/1", "", ""]];
    expect(mergeCsvIntoSheet(sheet, csv)).toMatchObject({ added: 1, updated: 0 });
  });

  it("CSVの列の順番が違っても、シートの見出しに合わせて入れる。知らない列は無視", () => {
    const csv = [
      ["面接日", "年齢", "スタッフNo", "性別", "住所", "Next Action", "新しい列"],
      ["2026/11/2", "40", "100004", "女", "千葉県 船橋市", "【週5】", "x"],
    ];
    const r = mergeCsvIntoSheet(sheet, csv);
    expect(r.ignoredColumns).toEqual(["新しい列"]);
    expect(r.values[3]).toEqual(["100004", "", "40", "女", "千葉県 船橋市", "2026/11/2", "", "【週5】", ""]);
  });

  it("空行は数えずに飛ばす。中身があるのに読めない行はskipped", () => {
    const csv = [H, ["", "", "", "", "", "", "", ""], ["", "名前だけ", "", "", "", "", "", ""]];
    expect(mergeCsvIntoSheet(sheet, csv)).toMatchObject({ added: 0, updated: 0, skipped: 1 });
  });

  it("CSVに必要な列が無いとエラー", () => {
    expect(() => mergeCsvIntoSheet(sheet, [["a", "b"]])).toThrow(/必要な列/);
  });

  it("シートが空ならCSVの見出しで始める", () => {
    const r = mergeCsvIntoSheet([], [H, ["1", "x", "20", "女", "東京都 北区", "2026/1/1", "", ""]]);
    expect(r.values[0]).toEqual(H);
    expect(r.added).toBe(1);
  });
});
