import { describe, expect, it } from "vitest";
import {
  EMPTY_FILTERS,
  ageBand,
  applyFilters,
  computeKpis,
  experienceByAge,
  median,
  monthlyCounts,
} from "./aggregate";
import type { Registrant } from "./types";

const base: Registrant = {
  staffNo: "1",
  age: 25,
  gender: "女",
  segment: "東京",
  pref: "東京都",
  city: "足立区",
  cityMerged: "足立区",
  station: "",
  interviewDate: new Date(2026, 9, 7),
  workday: "週5",
  experience: null,
  constraints: [],
  languages: [],
  country: null,
  visa: null,
};
const mk = (o: Partial<Registrant>): Registrant => ({ ...base, ...o });

describe("ageBand / median", () => {
  it("年代の区切り", () => {
    expect([18, 19, 20, 24, 25, 59, 60, 70].map(ageBand)).toEqual([
      "〜19", "〜19", "20–24", "20–24", "25–29", "55–59", "60+", "60+",
    ]);
  });
  it("中央値", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

describe("applyFilters", () => {
  const rs = [
    mk({ staffNo: "a", interviewDate: new Date(2026, 9, 1), gender: "男", age: 40 }),
    mk({ staffNo: "b", interviewDate: new Date(2026, 10, 30), pref: "大分県", city: "大分市", cityMerged: "大分市" }),
    mk({ staffNo: "c", interviewDate: null }),
  ];
  it("期間は両端を含む・面接日が無い人は期間指定時に除外", () => {
    const got = applyFilters(rs, { ...EMPTY_FILTERS, from: "2026-10-01", to: "2026-11-30" }, "ward");
    expect(got.map((r) => r.staffNo)).toEqual(["a", "b"]);
  });
  it("性別・年齢・県（4都県以外は「その他」）", () => {
    expect(applyFilters(rs, { ...EMPTY_FILTERS, genders: ["男"] }, "ward").map((r) => r.staffNo)).toEqual(["a"]);
    expect(applyFilters(rs, { ...EMPTY_FILTERS, ageMax: 30 }, "ward").map((r) => r.staffNo)).toEqual(["b", "c"]);
    expect(applyFilters(rs, { ...EMPTY_FILTERS, prefs: ["その他"] }, "ward").map((r) => r.staffNo)).toEqual(["b"]);
  });
});

describe("computeKpis", () => {
  it("未経験と未記入を分けて数える", () => {
    const k = computeKpis([mk({ experience: "未経験" }), mk({ experience: "3年以上" }), mk({})]);
    expect(k).toMatchObject({ total: 3, inexperienced: 1, experienceUnknown: 1, week5: 3 });
  });
});

describe("monthlyCounts", () => {
  it("間の0人の月も出し、期間内かどうかを付ける", () => {
    const all = [mk({ interviewDate: new Date(2026, 7, 3) }), mk({ interviewDate: new Date(2026, 9, 3) })];
    const bars = monthlyCounts(all, all, { ...EMPTY_FILTERS, from: "2026-10-01" });
    expect(bars.map((b) => [b.month, b.count, b.inRange])).toEqual([
      [8, 1, false],
      [9, 0, false],
      [10, 1, true],
    ]);
  });
});

describe("experienceByAge", () => {
  it("先頭が全体、未記入も数える", () => {
    const rows = experienceByAge([mk({ experience: "未経験" }), mk({ age: 45 })]);
    expect(rows[0]).toMatchObject({ band: "全体", total: 2 });
    expect(rows[0].counts.未経験).toBe(1);
    expect(rows[0].counts.未記入).toBe(1);
  });
});
