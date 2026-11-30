import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AGE_BANDS,
  EMPTY_FILTERS,
  MAIN_PREFS,
  ageBand,
  ageGender,
  applyFilters,
  cityKey,
  cityLabel,
  computeKpis,
  constraintCounts,
  countBy,
  experienceByAge,
  languageCounts,
  matchesNonDate,
  monthlyCounts,
  pct,
  prefGroup,
  toDateKey,
  workdayByAge,
} from "./lib/aggregate";
import type { Filters, MonthBar } from "./lib/aggregate";
import { csvTextToGrid, decodeCsv, fromTransfer, parseCsvText } from "./lib/parse";
import type { ParseResult } from "./lib/parse";
import { fetchGasData, isGas, uploadCsvToSheet } from "./lib/gas";
import { GAS_URL } from "./config";
import { makeSampleRecords } from "./lib/sample";
import { AgeGenderChart, Card, HBars, MonthlyChart, ShareBar, StackedByAge } from "./components/Charts";
import type { StackKey } from "./components/Charts";
import { Sidebar } from "./components/Sidebar";
import { useTipApi } from "./components/Tooltip";

interface Dataset extends ParseResult {
  source: "gas" | "csv" | "sample";
  fileName: string;
  loadedAt: Date;
}

/**
 * gas   : Apps Script の社内用ページの中（本番）。シートから読み、編集権限のある人はCSVをシートに追加できる
 * local : 開発中（npm run dev）。CSVやサンプルをその場で読むだけ
 * moved : GitHub Pages を直接開いたとき。社内用ページへ案内する
 */
type Mode = "gas" | "local" | "moved";
const detectMode = (): Mode => (isGas() ? "gas" : import.meta.env.DEV ? "local" : "moved");

const WORKDAY_KEYS: StackKey[] = [
  { key: "週5", color: "var(--o4)" },
  { key: "週3〜4", color: "var(--o3)" },
  { key: "週1〜2", color: "var(--o1)", lightInk: true },
  { key: "未記入", color: "var(--unknown)", lightInk: true },
];
const EXPERIENCE_KEYS: StackKey[] = [
  { key: "未経験", color: "var(--o1)", lightInk: true },
  { key: "1年未満", color: "var(--o2)" },
  { key: "1年以上", color: "var(--o3)" },
  { key: "3年以上", color: "var(--o4)" },
  { key: "未記入", color: "var(--unknown)", lightInk: true },
];
const PREF_COLORS: Record<string, StackKey> = {
  東京都: { key: "東京都", color: "#2a78d6" },
  神奈川県: { key: "神奈川県", color: "#eb6834" },
  埼玉県: { key: "埼玉県", color: "#1baf7a", lightInk: true },
  千葉県: { key: "千葉県", color: "#eda100", lightInk: true },
  その他: { key: "その他", color: "var(--unknown)", lightInk: true },
};

export function App() {
  const [mode] = useState<Mode>(detectMode);
  const [data, setData] = useState<Dataset | null>(null);
  const [canUpload, setCanUpload] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [cityMode, setCityMode] = useState<"ward" | "city">("ward");
  const [dragging, setDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const fail = (e: unknown, fallback: string) => setError(e instanceof Error ? e.message : fallback);

  /** シートから読み直す（Apps Script経由）。絞り込み条件はそのまま */
  const loadFromSheet = useCallback(async () => {
    setLoading(true);
    try {
      const d = await fetchGasData();
      setData({ ...fromTransfer(d), source: "gas", fileName: "シート「登録分析｜データ」", loadedAt: new Date() });
      setCanUpload(d.canUpload);
      setError(null);
    } catch (e) {
      fail(e, "シートを読み込めませんでした。");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (mode === "gas") void loadFromSheet();
  }, [mode, loadFromSheet]);

  /** CSVを受け取ったとき：本番ならシートに足す、開発中ならその場で表示する */
  const handleFile = useCallback(
    async (file: File) => {
      if (mode === "moved") return;
      if (mode === "gas" && !canUpload) return;
      setLoading(true);
      setNotice(null);
      try {
        const text = decodeCsv(await file.arrayBuffer());
        if (mode === "gas") {
          const r = await uploadCsvToSheet(csvTextToGrid(text), file.name);
          const extra = [
            r.skipped ? `読めなかった行 ${r.skipped}行` : "",
            r.ignoredColumns.length ? `シートに無い列は入れていません（${r.ignoredColumns.join("、")}）` : "",
          ].filter(Boolean);
          setNotice(`「${file.name}」をシートに追加しました：新しい人 ${r.added}名・更新 ${r.updated}名${extra.length ? `。${extra.join("。")}` : ""}`);
          await loadFromSheet();
        } else {
          const result = parseCsvText(text);
          if (result.records.length === 0) throw new Error("読み込める行がありませんでした。");
          setData({ ...result, source: "csv", fileName: file.name, loadedAt: new Date() });
          setFilters(EMPTY_FILTERS);
        }
        setError(null);
      } catch (e) {
        fail(e, "CSVを読み込めませんでした。");
      } finally {
        setLoading(false);
      }
    },
    [mode, canUpload, loadFromSheet],
  );

  const acceptsFiles = mode === "local" || (mode === "gas" && canUpload);

  // 画面のどこにドロップしても受け取れるようにする
  useEffect(() => {
    if (!acceptsFiles) return;
    let depth = 0;
    const isFile = (e: DragEvent) => e.dataTransfer?.types.includes("Files");
    const enter = (e: DragEvent) => { if (isFile(e)) { depth++; setDragging(true); } };
    const leave = (e: DragEvent) => { if (isFile(e) && --depth <= 0) { depth = 0; setDragging(false); } };
    const over = (e: DragEvent) => { if (isFile(e)) e.preventDefault(); };
    const drop = (e: DragEvent) => {
      if (!isFile(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const file = e.dataTransfer?.files[0];
      if (file) void handleFile(file);
    };
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, [acceptsFiles, handleFile]);

  const loadSample = () => {
    setData({
      records: makeSampleRecords(),
      skippedCount: 0,
      duplicateCount: 0,
      source: "sample",
      fileName: "サンプルデータ（架空）",
      loadedAt: new Date(),
    });
    setFilters(EMPTY_FILTERS);
    setError(null);
  };

  const filePicker = (
    <input
      ref={fileInput}
      type="file"
      accept=".csv,text/csv"
      hidden
      onChange={(e) => {
        const file = e.target.files?.[0];
        if (file) void handleFile(file);
        e.target.value = "";
      }}
    />
  );

  const openPicker = () => fileInput.current?.click();

  return (
    <>
      {filePicker}
      {dragging && (
        <div className="drag-overlay">{mode === "gas" ? "ここにMyStaffのCSVをドロップするとシートに追加します" : "ここにCSVをドロップ"}</div>
      )}
      {data ? (
        <Report
          data={data}
          filters={filters}
          setFilters={setFilters}
          cityMode={cityMode}
          setCityMode={setCityMode}
          onReload={mode === "gas" ? () => void loadFromSheet() : undefined}
          onAddCsv={acceptsFiles ? openPicker : undefined}
          addCsvLabel={mode === "gas" ? "CSVをシートに追加" : "CSVを読み込む"}
          loading={loading}
          notice={notice}
          error={error}
        />
      ) : (
        <main className="main" style={{ margin: "0 auto", maxWidth: 720, paddingTop: 64 }}>
          <div className="page-kicker">STAFF BRIDGE</div>
          <h1 className="page-title">登録者傾向レポート</h1>
          <div className={`drop ${dragging ? "over" : ""}`} style={{ marginTop: 20 }}>
            {mode === "gas" && (
              <>
                <h2>{error ? "読み込めませんでした" : "シートを読み込んでいます…"}</h2>
                {error && (
                  <button className="btn primary" onClick={() => void loadFromSheet()}>もう一度読み込む</button>
                )}
              </>
            )}
            {mode === "moved" && (
              <>
                <h2>このページは社内用のURLに移りました</h2>
                <p className="card-summary">
                  データを守るため、レポートは staff-b.com のアカウントでだけ開ける社内用ページで見られます。
                </p>
                {GAS_URL ? (
                  <a className="btn primary" href={GAS_URL}>社内用ページを開く</a>
                ) : (
                  <p className="card-hint">社内用ページのURLは担当者に確認してください。</p>
                )}
              </>
            )}
            {mode === "local" && (
              <>
                <h2>開発用：CSVを読み込んでください</h2>
                <p className="card-summary">本番（Apps Scriptのページ）ではシートから自動で読み込みます。</p>
                <div style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
                  <button className="btn primary" onClick={openPicker}>CSVファイルを選ぶ</button>
                  <button className="btn" onClick={loadSample}>架空のサンプルで試す</button>
                </div>
              </>
            )}
            {error && <p className="error">{error}</p>}
          </div>
        </main>
      )}
    </>
  );
}

function Report(props: {
  data: Dataset;
  filters: Filters;
  setFilters: (f: Filters) => void;
  cityMode: "ward" | "city";
  setCityMode: (m: "ward" | "city") => void;
  onReload?: () => void;
  onAddCsv?: () => void;
  addCsvLabel: string;
  loading: boolean;
  notice: string | null;
  error: string | null;
}) {
  const { data, filters, setFilters, cityMode, setCityMode } = props;
  const all = data.records;
  const rs = useMemo(() => applyFilters(all, filters, cityMode), [all, filters, cityMode]);
  const nonDate = useMemo(() => all.filter((r) => matchesNonDate(r, filters, cityMode)), [all, filters, cityMode]);
  const kpi = useMemo(() => computeKpis(rs), [rs]);
  const months = useMemo(() => monthlyCounts(all, nonDate, filters), [all, nonDate, filters]);
  const ag = useMemo(() => ageGender(rs), [rs]);
  const wd = useMemo(() => workdayByAge(rs), [rs]);
  const ex = useMemo(() => experienceByAge(rs), [rs]);
  const cons = useMemo(() => constraintCounts(rs), [rs]);
  const langs = useMemo(() => languageCounts(rs), [rs]);
  const prefs = useMemo(() => {
    const c = countBy(rs, (r) => prefGroup(r.pref));
    return [...MAIN_PREFS, "その他"].map((k) => ({ key: k, count: c.find((x) => x.key === k)?.count ?? 0 })).filter((x) => x.count > 0);
  }, [rs]);
  const cities = useMemo(() => countBy(rs, (r) => cityKey(r, cityMode)).slice(0, 15), [rs, cityMode]);
  const segments = useMemo(() => countBy(rs, (r) => r.segment), [rs]);
  const foreign = useMemo(() => rs.filter((r) => r.country !== null), [rs]);
  const countries = useMemo(() => countBy(foreign, (r) => r.country ?? "不明"), [foreign]);
  const visas = useMemo(() => countBy(foreign, (r) => r.visa ?? "記載なし"), [foreign]);

  const dates = all.map((r) => r.interviewDate).filter((d): d is Date => !!d);
  const fmt = (d: Date) => `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
  const range = dates.length
    ? `${fmt(new Date(Math.min(...dates.map(Number))))} 〜 ${fmt(new Date(Math.max(...dates.map(Number))))}`
    : "—";

  const pickMonth = (b: MonthBar) => {
    const from = toDateKey(new Date(b.year, b.month - 1, 1));
    const to = toDateKey(new Date(b.year, b.month, 0));
    if (filters.from === from && filters.to === to) setFilters({ ...filters, from: "", to: "" });
    else setFilters({ ...filters, from, to });
  };

  const toggleCity = (key: string) =>
    setFilters({
      ...filters,
      cities: filters.cities.includes(key) ? filters.cities.filter((c) => c !== key) : [...filters.cities, key],
    });

  const n = rs.length;
  const topBand = (key: "female" | "male") => {
    const best = [...ag].sort((a, b) => b[key] - a[key])[0];
    return best && best[key] > 0 ? `${best.band}歳（${best[key]}名）` : "—";
  };
  const under30 = rs.filter((r) => AGE_BANDS.indexOf(ageBand(r.age)) <= 2).length;
  const withConstraint = rs.filter((r) => r.constraints.length > 0).length;
  const topCons = [...cons].sort((a, b) => b.count - a.count)[0];
  const withLang = rs.filter((r) => r.languages.length > 0).length;
  const total = wd[0];
  const exTotal = ex[0];
  const exKnown = n - exTotal.counts.未記入;

  return (
    <div className="layout">
      <Sidebar records={all} filters={filters} setFilters={setFilters} cityMode={cityMode} />
      <main className="main">
        <div className="page-kicker">STAFF BRIDGE</div>
        <h1 className="page-title">登録者傾向レポート</h1>
        <div className="meta">
          <span>データ：<b>{data.fileName}</b></span>
          <span>面接日：<b>{range}</b></span>
          <span>読み込み：<b>{data.loadedAt.toLocaleString("ja-JP", { dateStyle: "short", timeStyle: "short" })}</b></span>
          {data.skippedCount > 0 && <span>年齢が読めず除外：<b>{data.skippedCount}件</b></span>}
          {data.duplicateCount > 0 && <span>同じ人の重複行をまとめた：<b>{data.duplicateCount}行</b></span>}
        </div>
        <div className="toolbar">
          {props.onAddCsv && (
            <button className="btn primary" disabled={props.loading} onClick={props.onAddCsv}>
              {props.loading ? "処理中…" : props.addCsvLabel}
            </button>
          )}
          {props.onReload && (
            <button className="btn" disabled={props.loading} onClick={props.onReload}>最新の内容に更新</button>
          )}
          <button className="btn" onClick={() => window.print()}>印刷・PDF</button>
        </div>
        {props.notice && <p className="notice no-print">{props.notice}</p>}
        {props.error && <p className="error no-print" style={{ marginTop: -8, marginBottom: 16 }}>{props.error}</p>}

        <section className="card count-card">
          <span className="count-big num">該当 {n.toLocaleString()}<small>名</small></span>
          <span className="count-sub">／ 全 {all.length.toLocaleString()} 名</span>
          <span className="filter-summary">{describeFilters(filters)}</span>
        </section>

        <div className="kpis">
          <Kpi color="var(--kpi-1)" value={pct(kpi.female, n)} unit="%" label="女性比率" sub={`女性 ${kpi.female}・男性 ${kpi.male}`} />
          <Kpi
            color="var(--kpi-2)"
            value={kpi.medianAge === null ? "—" : Math.round(kpi.medianAge)}
            unit="歳"
            label="年齢の中央値"
            sub={kpi.minAge === null ? "" : `${kpi.minAge}〜${kpi.maxAge}歳`}
          />
          <Kpi
            color="var(--kpi-3)"
            value={n - kpi.experienceUnknown === 0 ? "—" : pct(kpi.inexperienced, n - kpi.experienceUnknown)}
            unit="%"
            label="販売未経験"
            sub={`記載のある${n - kpi.experienceUnknown}名中 ${kpi.inexperienced}名`}
          />
          <Kpi color="var(--kpi-4)" value={pct(kpi.week5, n)} unit="%" label="週5勤務希望" sub={`${kpi.week5}名・日数の未記入 ${kpi.workdayUnknown}名`} />
        </div>

        <Card no="01" title="月別の登録面接数" hint="濃い色＝絞り込み期間の範囲内。棒をクリックでその月に絞り込み（もう一度で解除）">
          <MonthlyChart bars={months} onPick={pickMonth} />
        </Card>

        {n === 0 ? (
          <Card title="該当者がいません"><p className="empty-note">絞り込み条件をゆるめてください。</p></Card>
        ) : (
          <>
            <div className="grid-2">
              <Card
                no="02"
                title="年齢 × 性別"
                summary={`女性は${topBand("female")}、男性は${topBand("male")}が最多。29歳以下は全体の${pct(under30, n)}%。`}
              >
                <AgeGenderChart rows={ag} />
              </Card>
              <Card
                no="03"
                title="年代別 勤務希望日数"
                summary={`週5 ${pct(total.counts.週5, n)}%・週3〜4 ${pct(total.counts["週3〜4"], n)}%・週1〜2 ${pct(total.counts["週1〜2"], n)}%（未記入 ${pct(total.counts.未記入, n)}%）。`}
              >
                <StackedByAge rows={wd} keys={WORKDAY_KEYS} />
              </Card>
            </div>

            <div className="grid-2">
              <Card
                no="04"
                title="年代 × 販売経験"
                summary={
                  exKnown === 0
                    ? "経験年数の記載がある人はいません。"
                    : `経験の記載がある${exKnown}名のうち、未経験 ${pct(exTotal.counts.未経験, exKnown)}%、3年以上 ${pct(exTotal.counts["3年以上"], exKnown)}%。未記入 ${exTotal.counts.未記入}名は除いています。`
                }
              >
                <StackedByAge rows={ex} keys={EXPERIENCE_KEYS} excludeUnknown />
              </Card>
              <div>
                <Card
                  no="05"
                  title="勤務条件の制約"
                  summary={
                    withConstraint === 0
                      ? "制約の記載がある人はいません。"
                      : `${pct(withConstraint, n)}%が何らかの制約あり。最多は「${topCons.key}」（${pct(topCons.count, n)}%）。複数該当あり。`
                  }
                >
                  <div className="big-stat">
                    <span className="v num">{pct(n - withConstraint, n)}%</span>
                    <span className="count-sub">制約なし（{n - withConstraint}名）</span>
                  </div>
                  <HBars items={cons} total={n} />
                </Card>
                <Card
                  no="06"
                  title="語学"
                  summary={withLang === 0 ? "語学の記載がある人はいません。" : `語学の記載がある人は ${withLang}名（${pct(withLang, n)}%）。複数該当あり。`}
                >
                  {langs.length > 0 && <HBars items={langs.slice(0, 8)} total={n} />}
                </Card>
              </div>
            </div>

            <Card
              no="07"
              title="外国籍"
              summary={
                data.nationalityMissing
                  ? "国籍を集計するには、Apps Script の Lib.gs を新しいものに貼り替える必要があります。"
                  : foreign.length === 0
                    ? "外国籍の記載がある人はいません。"
                    : `外国籍の記載がある人は ${foreign.length}名（${pct(foreign.length, n)}%）。最多は${countries[0].key}（${countries[0].count}名）。`
              }
            >
              {!data.nationalityMissing && foreign.length > 0 && (
                <>
                  <div className="big-stat">
                    <span className="v num">{pct(foreign.length, n)}%</span>
                    <span className="count-sub">外国籍の記載あり（{foreign.length}名）</span>
                  </div>
                  <div className="res-grid">
                    <div>
                      <h4 className="sub-title">国・地域</h4>
                      <HBars items={countries} total={n} />
                    </div>
                    <div>
                      <h4 className="sub-title">在留資格</h4>
                      <HBars items={visas} total={n} />
                    </div>
                  </div>
                </>
              )}
              <p className="card-hint">
                Next Action の【】内の「中国｜技人国」のような記載から読み取っています。記載が無い人は外国籍に数えていません（日本国籍とは限りません）。「元◯◯籍」は数えません。
              </p>
            </Card>

            <Card no="08" title="居住地" summary={`${n.toLocaleString()}名の住まい。市区町村をクリックで絞り込み。`}>
              <div className="res-grid">
                <div>
                  <h4 className="sub-title">都道府県別の構成比</h4>
                  <ShareBar items={prefs} total={n} colors={prefs.map((p) => PREF_COLORS[p.key])} />
                  <h4 className="sub-title" style={{ marginTop: 20 }}>担当セグメント</h4>
                  <HBars
                    items={segments}
                    total={n}
                    active={filters.segments}
                    onPick={(s) =>
                      setFilters({
                        ...filters,
                        segments: filters.segments.includes(s) ? filters.segments.filter((x) => x !== s) : [...filters.segments, s],
                      })
                    }
                  />
                </div>
                <div>
                  <h4 className="sub-title">
                    市区町村 上位15
                    <span className="seg-toggle">
                      <button aria-pressed={cityMode === "ward"} onClick={() => setCityMode("ward")}>区ごと</button>
                      <button aria-pressed={cityMode === "city"} onClick={() => setCityMode("city")}>市でまとめる</button>
                    </span>
                  </h4>
                  <CityRank cities={cities} active={filters.cities} onPick={toggleCity} />
                </div>
              </div>
            </Card>
          </>
        )}

        <p className="footer">
          出典：{data.fileName}・登録日＝面接日。日数・経験・勤務条件・語学は Next Action 欄の【】内などの記載から自動で読み取っています（書いていない人は「未記入」）。
        </p>
      </main>
    </div>
  );
}

function Kpi(props: { color: string; value: number | string; unit: string; label: string; sub: string }) {
  return (
    <div className="kpi" style={{ background: props.color }}>
      <div className="kpi-value num">
        {props.value}
        <small>{props.unit}</small>
      </div>
      <div className="kpi-label">{props.label}</div>
      <div className="kpi-sub">{props.sub}</div>
    </div>
  );
}

function CityRank({ cities, active, onPick }: { cities: { key: string; count: number }[]; active: string[]; onPick: (k: string) => void }) {
  const tip = useTipApi();
  const max = Math.max(1, ...cities.map((c) => c.count));
  return (
    <ol className="rank">
      {cities.map((c, i) => (
        <li
          key={c.key}
          className={active.includes(c.key) ? "active" : ""}
          onClick={() => onPick(c.key)}
          onMouseMove={(e) => tip.show(e, <><b>{cityLabel(c.key)}</b>：{c.count}名<br />クリックで絞り込み</>)}
          onMouseLeave={tip.hide}
        >
          <span className="r num">{i + 1}</span>
          <span>{cityLabel(c.key)}</span>
          <div className="mini-bar" style={{ width: `${(c.count / max) * 100}%` }} />
          <span className="n num">{c.count}</span>
        </li>
      ))}
    </ol>
  );
}

function describeFilters(f: Filters): string {
  const parts: string[] = [];
  if (f.from || f.to) parts.push(`面接日 ${f.from.replaceAll("-", "/") || "…"}〜${f.to.replaceAll("-", "/") || "…"}`);
  if (f.genders.length) parts.push(f.genders.map((g) => (g === "女" ? "女性" : "男性")).join("・"));
  if (f.ageMin !== null || f.ageMax !== null) parts.push(`${f.ageMin ?? ""}〜${f.ageMax ?? ""}歳`);
  if (f.prefs.length) parts.push(f.prefs.join("・"));
  if (f.cities.length) parts.push(f.cities.map(cityLabel).join("・"));
  if (f.segments.length) parts.push(`セグメント：${f.segments.join("・")}`);
  return parts.length ? `条件：${parts.join(" ／ ")}` : "条件なし（全件）";
}
