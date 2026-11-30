import type { ReactNode } from "react";
import { useTipApi } from "./Tooltip";
import { pct } from "../lib/aggregate";
import type { AgeGenderRow, MonthBar, StackRow } from "../lib/aggregate";

export function Card(props: { no?: string; title: string; hint?: string; summary?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`card ${props.className ?? ""}`}>
      <div className="card-head">
        {props.no && <span className="card-no">{props.no}</span>}
        <h3 className="card-title">{props.title}</h3>
        {props.hint && <span className="card-hint">{props.hint}</span>}
      </div>
      {props.summary && <p className="card-summary">{props.summary}</p>}
      {props.children}
    </section>
  );
}

/* ---------- 月別の登録面接数 ---------- */

export function MonthlyChart({ bars, onPick }: { bars: MonthBar[]; onPick: (b: MonthBar) => void }) {
  const tip = useTipApi();
  if (bars.length === 0) return <p className="empty-note">面接日のデータがありません。</p>;
  const W = 760;
  const H = 220;
  const top = 22;
  const bottom = 36;
  const plotH = H - top - bottom;
  const max = Math.max(1, ...bars.map((b) => b.count));
  const slot = W / bars.length;
  const bw = Math.min(56, slot * 0.6);
  const labelAll = bars.length <= 12;
  const maxIdx = bars.findIndex((b) => b.count === max);
  return (
    <div className="month-chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="月別の登録面接数">
        <line className="grid" x1={0} x2={W} y1={top + plotH} y2={top + plotH} />
        {bars.map((b, i) => {
          const h = (b.count / max) * plotH;
          const x = i * slot + (slot - bw) / 2;
          const y = top + plotH - h;
          const showVal = labelAll || i === maxIdx || i === bars.length - 1;
          const showYear = i === 0 || b.month === 1;
          return (
            <g
              key={b.key}
              className="bar"
              onClick={() => onPick(b)}
              onMouseMove={(e) =>
                tip.show(e, (
                  <>
                    <b>{b.year}年{b.month}月</b>：{b.count}名
                    <br />
                    クリックでこの月に絞り込み
                  </>
                ))
              }
              onMouseLeave={tip.hide}
            >
              {/* 当たり判定を棒より広く取る */}
              <rect x={i * slot} y={top} width={slot} height={plotH} fill="transparent" />
              <path
                d={roundedTop(x, y, bw, h, Math.min(4, h))}
                fill={b.inRange ? "var(--bar)" : "var(--bar-dim)"}
              />
              {showVal && (
                <text className="val num" x={x + bw / 2} y={y - 6} textAnchor="middle">
                  {b.count}
                </text>
              )}
              <text x={x + bw / 2} y={top + plotH + 15} textAnchor="middle">
                {b.month}月
              </text>
              {showYear && (
                <text x={x + bw / 2} y={top + plotH + 29} textAnchor="middle" style={{ fill: "var(--text-3)" }}>
                  {b.year}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function roundedTop(x: number, y: number, w: number, h: number, r: number) {
  if (h <= 0) return "";
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

/* ---------- 年齢 × 性別 ---------- */

export function AgeGenderChart({ rows }: { rows: AgeGenderRow[] }) {
  const tip = useTipApi();
  const max = Math.max(1, ...rows.flatMap((r) => [r.female, r.male]));
  const totalF = rows.reduce((s, r) => s + r.female, 0);
  const totalM = rows.reduce((s, r) => s + r.male, 0);
  return (
    <>
      <div className="legend">
        <span><i className="sw" style={{ background: "var(--female)" }} />女性 {totalF}</span>
        <span><i className="sw" style={{ background: "var(--male)" }} />男性 {totalM}</span>
      </div>
      <div className="pyramid">
        <div className="pyr-head" style={{ textAlign: "right" }}>女性</div>
        <div />
        <div className="pyr-head">男性</div>
        {rows.map((r) => (
          <PyramidRow key={r.band} r={r} max={max} tip={tip} />
        ))}
      </div>
    </>
  );
}

function PyramidRow({ r, max, tip }: { r: AgeGenderRow; max: number; tip: ReturnType<typeof useTipApi> }) {
  const content = (
    <>
      <b>{r.band}歳</b>
      <br />
      女性 {r.female}名・男性 {r.male}名
    </>
  );
  const handlers = { onMouseMove: (e: React.MouseEvent) => tip.show(e, content), onMouseLeave: tip.hide };
  return (
    <>
      <div className="pyr-side f" {...handlers}>
        <span className="pyr-n num">{r.female || ""}</span>
        <div className="pyr-bar" style={{ width: `${(r.female / max) * 85}%` }} />
      </div>
      <div className="pyr-band">{r.band}</div>
      <div className="pyr-side m" {...handlers}>
        <div className="pyr-bar" style={{ width: `${(r.male / max) * 85}%` }} />
        <span className="pyr-n num">{r.male || ""}</span>
      </div>
    </>
  );
}

/* ---------- 年代別の100%積み上げ ---------- */

export interface StackKey {
  key: string;
  color: string;
  /** 明るい色の上は黒文字にする */
  lightInk?: boolean;
}

export function StackedByAge<K extends string>({ rows: rawRows, keys: rawKeys, excludeUnknown }: {
  rows: StackRow<K>[];
  keys: StackKey[];
  /** trueなら「未記入」を除いた人数を100%にする */
  excludeUnknown?: boolean;
}) {
  const tip = useTipApi();
  const keys = excludeUnknown ? rawKeys.filter((k) => k.key !== "未記入") : rawKeys;
  const rows = excludeUnknown
    ? rawRows.map((r) => ({ ...r, total: r.total - (r.counts["未記入" as K | "未記入"] ?? 0) }))
    : rawRows;
  return (
    <>
      <div className="legend">
        {keys.map((k) => (
          <span key={k.key}>
            <i className="sw" style={{ background: k.color }} />
            {k.key}
          </span>
        ))}
      </div>
      {rows.map((row) => (
        <div key={row.band} className={`stack-row ${row.band === "全体" ? "total" : ""}`}>
          <span className="stack-label">{row.band}</span>
          <div className="stack">
            {row.total === 0 ? (
              <div className="seg" style={{ flex: 1, background: "var(--surface-2)" }} />
            ) : (
              keys.map((k) => {
                const n = row.counts[k.key as K | "未記入"] ?? 0;
                if (n === 0) return null;
                const p = pct(n, row.total);
                return (
                  <div
                    key={k.key}
                    className={`seg num ${k.lightInk ? "light-ink" : ""}`}
                    style={{ flex: n, background: k.color }}
                    onMouseMove={(e) =>
                      tip.show(e, (
                        <>
                          <b>{row.band === "全体" ? "全体" : `${row.band}歳`}</b>
                          <br />
                          {k.key}：{n}名（{p}%）
                        </>
                      ))
                    }
                    onMouseLeave={tip.hide}
                  >
                    {p >= 9 ? `${p}%` : ""}
                  </div>
                );
              })
            )}
          </div>
          <span className="stack-n num">{row.total}</span>
        </div>
      ))}
      <p className="card-hint">
        各年代を100%とした構成比。右端の数字は人数{excludeUnknown ? "（未記入の人を除く）" : ""}。
      </p>
    </>
  );
}

/* ---------- 横棒（勤務条件・語学・セグメント） ---------- */

export function HBars({ items, total, onPick, active }: {
  items: { key: string; count: number }[];
  total: number;
  onPick?: (key: string) => void;
  active?: string[];
}) {
  const tip = useTipApi();
  const max = Math.max(1, ...items.map((i) => i.count));
  return (
    <div>
      {items.map((i) => (
        <div
          key={i.key}
          className="hbar-row"
          style={{ cursor: onPick ? "pointer" : undefined, opacity: active?.length && !active.includes(i.key) ? 0.45 : 1 }}
          onClick={onPick ? () => onPick(i.key) : undefined}
          onMouseMove={(e) => tip.show(e, <><b>{i.key}</b>：{i.count}名（{pct(i.count, total)}%）</>)}
          onMouseLeave={tip.hide}
        >
          <span className="hbar-label">{i.key}</span>
          <div className="hbar-track">
            <div className="hbar-fill" style={{ width: `${(i.count / max) * 100}%` }} />
          </div>
          <span className="hbar-val num">
            <b>{pct(i.count, total)}%</b> {i.count}
          </span>
        </div>
      ))}
    </div>
  );
}

/* ---------- 構成比の1本バー（都道府県） ---------- */

export function ShareBar({ items, total, colors }: { items: { key: string; count: number }[]; total: number; colors: StackKey[] }) {
  const tip = useTipApi();
  return (
    <>
      <div className="stack" style={{ height: 26, marginBottom: 8 }}>
        {items.map((i, idx) => (
          <div
            key={i.key}
            className={`seg num ${colors[idx % colors.length].lightInk ? "light-ink" : ""}`}
            style={{ flex: i.count, background: colors[idx % colors.length].color }}
            onMouseMove={(e) => tip.show(e, <><b>{i.key}</b>：{i.count}名（{pct(i.count, total)}%）</>)}
            onMouseLeave={tip.hide}
          >
            {pct(i.count, total) >= 8 ? `${pct(i.count, total)}%` : ""}
          </div>
        ))}
      </div>
      <div className="legend">
        {items.map((i, idx) => (
          <span key={i.key}>
            <i className="sw" style={{ background: colors[idx % colors.length].color }} />
            {i.key} <b className="num">{pct(i.count, total)}%</b>
          </span>
        ))}
      </div>
    </>
  );
}
