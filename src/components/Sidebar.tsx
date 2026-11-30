import { useMemo } from "react";
import { EMPTY_FILTERS, MAIN_PREFS, cityKey, cityLabel, countBy, prefGroup, toDateKey } from "../lib/aggregate";
import type { Filters } from "../lib/aggregate";
import type { Registrant } from "../lib/types";

interface Props {
  records: Registrant[];
  filters: Filters;
  setFilters: (f: Filters) => void;
  cityMode: "ward" | "city";
}

const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export function Sidebar({ records, filters: f, setFilters, cityMode }: Props) {
  const latest = useMemo(() => {
    const t = records.map((r) => r.interviewDate?.getTime() ?? 0);
    return t.length ? new Date(Math.max(...t)) : new Date();
  }, [records]);

  const presets: { label: string; months: number | null }[] = [
    { label: "全期間", months: null },
    { label: "直近1ヶ月", months: 1 },
    { label: "直近3ヶ月", months: 3 },
    { label: "直近6ヶ月", months: 6 },
  ];
  const presetRange = (months: number | null) => {
    if (months === null) return { from: "", to: "" };
    const from = new Date(latest.getFullYear(), latest.getMonth() - months, latest.getDate() + 1);
    return { from: toDateKey(from), to: toDateKey(latest) };
  };
  const isPreset = (months: number | null) => {
    const r = presetRange(months);
    return r.from === f.from && r.to === f.to;
  };

  const prefs = useMemo(() => {
    const present = new Set(records.map((r) => prefGroup(r.pref)));
    return [...MAIN_PREFS, "その他"].filter((p) => present.has(p));
  }, [records]);
  const segments = useMemo(() => countBy(records, (r) => r.segment).map((s) => s.key), [records]);
  const cityOptions = useMemo(
    () => countBy(records, (r) => cityKey(r, cityMode)).filter((c) => !f.cities.includes(c.key)),
    [records, cityMode, f.cities],
  );

  const num = (v: string) => (v.trim() === "" ? null : Number(v));

  return (
    <aside className="side">
      <div className="brand-sub">STAFF BRIDGE</div>
      <div className="brand">登録者ダッシュボード</div>

      <div className="side-head">
        <h2>絞り込み</h2>
        <button className="link-btn" onClick={() => setFilters(EMPTY_FILTERS)}>すべて解除</button>
      </div>

      <div className="fgroup">
        <div className="fgroup-label">登録日（面接日）</div>
        <label className="date-row">
          から
          <input type="date" value={f.from} onChange={(e) => setFilters({ ...f, from: e.target.value })} />
        </label>
        <label className="date-row">
          まで
          <input type="date" value={f.to} onChange={(e) => setFilters({ ...f, to: e.target.value })} />
        </label>
        <div className="chips" style={{ marginTop: 6 }}>
          {presets.map((p) => (
            <button
              key={p.label}
              className="chip"
              aria-pressed={isPreset(p.months)}
              onClick={() => setFilters({ ...f, ...presetRange(p.months) })}
            >
              {p.label}
            </button>
          ))}
        </div>
        <p className="side-note">「直近」はデータ内で一番新しい面接日（{toDateKey(latest).replaceAll("-", "/")}）から数えます。</p>
      </div>

      <div className="fgroup">
        <div className="fgroup-label">性別・年齢</div>
        <div className="chips">
          {["女", "男"].map((g) => (
            <button
              key={g}
              className="chip"
              aria-pressed={f.genders.includes(g)}
              onClick={() => setFilters({ ...f, genders: toggle(f.genders, g) })}
            >
              {g === "女" ? "女性" : "男性"}
            </button>
          ))}
        </div>
        <div className="age-row">
          <input
            type="number"
            min={15}
            max={80}
            placeholder="下限"
            aria-label="年齢の下限"
            value={f.ageMin ?? ""}
            onChange={(e) => setFilters({ ...f, ageMin: num(e.target.value) })}
          />
          〜
          <input
            type="number"
            min={15}
            max={80}
            placeholder="上限"
            aria-label="年齢の上限"
            value={f.ageMax ?? ""}
            onChange={(e) => setFilters({ ...f, ageMax: num(e.target.value) })}
          />
          歳
        </div>
      </div>

      <div className="fgroup">
        <div className="fgroup-label">居住地</div>
        <div className="chips">
          {prefs.map((p) => (
            <button
              key={p}
              className="chip"
              aria-pressed={f.prefs.includes(p)}
              onClick={() => setFilters({ ...f, prefs: toggle(f.prefs, p) })}
            >
              {p === "その他" ? p : p.replace(/[都県]$/, "")}
            </button>
          ))}
        </div>
        <select
          style={{ marginTop: 8 }}
          value=""
          aria-label="市区町村を追加"
          onChange={(e) => e.target.value && setFilters({ ...f, cities: [...f.cities, e.target.value] })}
        >
          <option value="">＋ 市区町村を追加…</option>
          {cityOptions.map((c) => (
            <option key={c.key} value={c.key}>
              {cityLabel(c.key)}（{c.count}）
            </option>
          ))}
        </select>
        {f.cities.length > 0 && (
          <div className="chips" style={{ marginTop: 8 }}>
            {f.cities.map((c) => (
              <button
                key={c}
                className="chip removable"
                aria-pressed
                aria-label={`${cityLabel(c)}を外す`}
                onClick={() => setFilters({ ...f, cities: f.cities.filter((x) => x !== c) })}
              >
                {cityLabel(c)}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="fgroup">
        <div className="fgroup-label">担当セグメント</div>
        <div className="chips">
          {segments.map((s) => (
            <button
              key={s}
              className="chip"
              aria-pressed={f.segments.includes(s)}
              onClick={() => setFilters({ ...f, segments: toggle(f.segments, s) })}
            >
              {s}
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
}
