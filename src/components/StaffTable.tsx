import { useMemo, useState } from "react";
import { cityKey, cityLabel } from "../lib/aggregate";
import type { Registrant } from "../lib/types";

type SortKey = "staffNo" | "gender" | "age" | "city" | "station" | "date" | "segment" | "workday" | "experience" | "constraints" | "languages";

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: "staffNo", label: "スタッフNo" },
  { key: "gender", label: "性別" },
  { key: "age", label: "年齢" },
  { key: "city", label: "居住地" },
  { key: "station", label: "最寄駅" },
  { key: "date", label: "面接日" },
  { key: "segment", label: "セグメント" },
  { key: "workday", label: "日数" },
  { key: "experience", label: "経験" },
  { key: "constraints", label: "勤務条件" },
  { key: "languages", label: "語学" },
];

const EXP_ORDER = ["未経験", "1年未満", "1年以上", "3年以上"];
const WD_ORDER = ["週1〜2", "週3〜4", "週5"];

function sortValue(r: Registrant, k: SortKey): string | number {
  switch (k) {
    case "age": return r.age;
    case "date": return r.interviewDate?.getTime() ?? 0;
    case "city": return cityKey(r, "ward");
    case "workday": return r.workday ? WD_ORDER.indexOf(r.workday) : -1;
    case "experience": return r.experience ? EXP_ORDER.indexOf(r.experience) : -1;
    case "constraints": return r.constraints.length;
    case "languages": return r.languages.join("・");
    case "staffNo": return Number(r.staffNo) || r.staffNo;
    default: return r[k];
  }
}

const fmtDate = (d: Date | null) => (d ? `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}` : "—");

/** 該当スタッフ一覧。氏名は持っていないので表示もしない */
export function StaffTable({ records }: { records: Registrant[] }) {
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "date", desc: true });
  const [limit, setLimit] = useState(30);

  const sorted = useMemo(() => {
    const s = [...records].sort((a, b) => {
      const va = sortValue(a, sort.key);
      const vb = sortValue(b, sort.key);
      const c = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb), "ja");
      return sort.desc ? -c : c;
    });
    return s;
  }, [records, sort]);

  const onSort = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, desc: !s.desc } : { key, desc: key === "date" || key === "age" }));

  return (
    <>
      <div className="table-wrap">
        <table className="staff">
          <thead>
            <tr>
              {COLUMNS.map((c) => (
                <th
                  key={c.key}
                  onClick={() => onSort(c.key)}
                  aria-sort={sort.key === c.key ? (sort.desc ? "descending" : "ascending") : undefined}
                >
                  {c.label}
                  {sort.key === c.key ? (sort.desc ? " ▼" : " ▲") : ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.slice(0, limit).map((r, i) => (
              <tr key={`${r.staffNo}-${i}`}>
                <td className="num">{r.staffNo}</td>
                <td>{r.gender}</td>
                <td className="num">{r.age}</td>
                <td>{cityLabel(cityKey(r, "ward"))}</td>
                <td className="station" title={r.station}>{r.station || "—"}</td>
                <td className="num">{fmtDate(r.interviewDate)}</td>
                <td>{r.segment}</td>
                <td>{r.workday ?? "—"}</td>
                <td>{r.experience ?? "—"}</td>
                <td>{r.constraints.length ? r.constraints.join("・") : "—"}</td>
                <td>{r.languages.length ? r.languages.join("・") : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sorted.length > limit && (
        <button className="btn more" onClick={() => setLimit((l) => l + 50)}>
          さらに{Math.min(50, sorted.length - limit)}名を表示
        </button>
      )}
    </>
  );
}
