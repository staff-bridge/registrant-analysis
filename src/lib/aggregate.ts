import { CONSTRAINTS, EXPERIENCES, WORKDAYS } from "./types";
import type { Constraint, Experience, Registrant, Workday } from "./types";

/* ---------- 絞り込み ---------- */

export interface Filters {
  /** yyyy-mm-dd。空なら制限なし */
  from: string;
  to: string;
  genders: string[];
  ageMin: number | null;
  ageMax: number | null;
  prefs: string[];
  cities: string[];
  segments: string[];
}

export const EMPTY_FILTERS: Filters = {
  from: "",
  to: "",
  genders: [],
  ageMin: null,
  ageMax: null,
  prefs: [],
  cities: [],
  segments: [],
};

export function toDateKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function inDateRange(r: Registrant, f: Pick<Filters, "from" | "to">): boolean {
  if (!f.from && !f.to) return true;
  if (!r.interviewDate) return false;
  const key = toDateKey(r.interviewDate);
  if (f.from && key < f.from) return false;
  if (f.to && key > f.to) return false;
  return true;
}

/** 期間以外の条件。月別グラフは期間外の月も薄く出すので、ここだけ別に使う */
export function matchesNonDate(r: Registrant, f: Filters, cityMode: "ward" | "city"): boolean {
  if (f.genders.length && !f.genders.includes(r.gender)) return false;
  if (f.ageMin !== null && r.age < f.ageMin) return false;
  if (f.ageMax !== null && r.age > f.ageMax) return false;
  if (f.prefs.length && !f.prefs.includes(prefGroup(r.pref))) return false;
  if (f.cities.length && !f.cities.includes(cityKey(r, cityMode))) return false;
  if (f.segments.length && !f.segments.includes(r.segment)) return false;
  return true;
}

export function applyFilters(records: Registrant[], f: Filters, cityMode: "ward" | "city"): Registrant[] {
  return records.filter((r) => inDateRange(r, f) && matchesNonDate(r, f, cityMode));
}

export const MAIN_PREFS = ["東京都", "神奈川県", "埼玉県", "千葉県"];
export const prefGroup = (pref: string) => (MAIN_PREFS.includes(pref) ? pref : "その他");
export const cityKey = (r: Registrant, mode: "ward" | "city") =>
  `${r.pref} ${mode === "ward" ? r.city : r.cityMerged}`;
/** 一覧などで見せる名前（東京・神奈川・埼玉・千葉以外は県名を付ける） */
export const cityLabel = (key: string) => {
  const [pref, ...rest] = key.split(" ");
  return MAIN_PREFS.includes(pref) ? rest.join(" ") : `${pref.replace(/[都道府県]$/, "")} ${rest.join(" ")}`;
};

/* ---------- 集計 ---------- */

export const AGE_BANDS = ["〜19", "20–24", "25–29", "30–34", "35–39", "40–44", "45–49", "50–54", "55–59", "60+"];

export function ageBand(age: number): string {
  if (age < 20) return AGE_BANDS[0];
  if (age >= 60) return AGE_BANDS[AGE_BANDS.length - 1];
  return AGE_BANDS[Math.floor((age - 20) / 5) + 1];
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export const pct = (n: number, total: number) => (total === 0 ? 0 : Math.round((n / total) * 100));

export interface Kpis {
  total: number;
  female: number;
  male: number;
  medianAge: number | null;
  minAge: number | null;
  maxAge: number | null;
  inexperienced: number;
  experienceUnknown: number;
  week5: number;
  workdayUnknown: number;
}

export function computeKpis(rs: Registrant[]): Kpis {
  const ages = rs.map((r) => r.age);
  return {
    total: rs.length,
    female: rs.filter((r) => r.gender === "女").length,
    male: rs.filter((r) => r.gender === "男").length,
    medianAge: median(ages),
    minAge: ages.length ? Math.min(...ages) : null,
    maxAge: ages.length ? Math.max(...ages) : null,
    inexperienced: rs.filter((r) => r.experience === "未経験").length,
    experienceUnknown: rs.filter((r) => r.experience === null).length,
    week5: rs.filter((r) => r.workday === "週5").length,
    workdayUnknown: rs.filter((r) => r.workday === null).length,
  };
}

export interface MonthBar {
  key: string; // 2026-10
  year: number;
  month: number;
  count: number;
  inRange: boolean;
}

/** 月別の人数。データの最初の月〜最後の月まで、0人の月も入れる */
export function monthlyCounts(all: Registrant[], filtered: Registrant[], f: Filters): MonthBar[] {
  const dates = all.map((r) => r.interviewDate).filter((d): d is Date => d !== null);
  if (dates.length === 0) return [];
  const min = new Date(Math.min(...dates.map((d) => d.getTime())));
  const max = new Date(Math.max(...dates.map((d) => d.getTime())));
  const counts = new Map<string, number>();
  for (const r of filtered) {
    if (!r.interviewDate) continue;
    const k = monthKey(r.interviewDate);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const bars: MonthBar[] = [];
  for (let d = new Date(min.getFullYear(), min.getMonth(), 1); d <= max; d.setMonth(d.getMonth() + 1)) {
    const k = monthKey(d);
    const first = toDateKey(d);
    const last = toDateKey(new Date(d.getFullYear(), d.getMonth() + 1, 0));
    const inRange = (!f.from || last >= f.from) && (!f.to || first <= f.to);
    bars.push({ key: k, year: d.getFullYear(), month: d.getMonth() + 1, count: counts.get(k) ?? 0, inRange });
  }
  return bars;
}

const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

export interface AgeGenderRow {
  band: string;
  female: number;
  male: number;
}

export function ageGender(rs: Registrant[]): AgeGenderRow[] {
  return AGE_BANDS.map((band) => {
    const inBand = rs.filter((r) => ageBand(r.age) === band);
    return {
      band,
      female: inBand.filter((r) => r.gender === "女").length,
      male: inBand.filter((r) => r.gender === "男").length,
    };
  });
}

export interface StackRow<K extends string> {
  band: string;
  total: number;
  counts: Record<K | "未記入", number>;
}

/** 年代ごとに、カテゴリ（勤務日数・経験）の人数を数える。先頭行は「全体」 */
function stackByAge<K extends string>(
  rs: Registrant[],
  keys: K[],
  pick: (r: Registrant) => K | null,
): StackRow<K>[] {
  const build = (band: string, group: Registrant[]): StackRow<K> => {
    const counts = Object.fromEntries([...keys, "未記入"].map((k) => [k, 0])) as Record<K | "未記入", number>;
    for (const r of group) counts[pick(r) ?? "未記入"]++;
    return { band, total: group.length, counts };
  };
  return [build("全体", rs), ...AGE_BANDS.map((b) => build(b, rs.filter((r) => ageBand(r.age) === b)))];
}

export const workdayByAge = (rs: Registrant[]) => stackByAge<Workday>(rs, WORKDAYS, (r) => r.workday);
export const experienceByAge = (rs: Registrant[]) => stackByAge<Experience>(rs, EXPERIENCES, (r) => r.experience);

export function constraintCounts(rs: Registrant[]): { key: Constraint; count: number }[] {
  return CONSTRAINTS.map((key) => ({ key, count: rs.filter((r) => r.constraints.includes(key)).length }));
}

export function countBy(rs: Registrant[], key: (r: Registrant) => string): { key: string; count: number }[] {
  const m = new Map<string, number>();
  for (const r of rs) m.set(key(r), (m.get(key(r)) ?? 0) + 1);
  return [...m.entries()].map(([k, count]) => ({ key: k, count })).sort((a, b) => b.count - a.count);
}

export function languageCounts(rs: Registrant[]): { key: string; count: number }[] {
  const m = new Map<string, number>();
  for (const r of rs) for (const l of r.languages) m.set(l, (m.get(l) ?? 0) + 1);
  return [...m.entries()].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count);
}
