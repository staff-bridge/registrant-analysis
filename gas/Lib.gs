var RA = (function(exports) {
	Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
	// src/lib/extract.ts
	/** 【】の中身をすべて取り出して、「、」や「｜」で区切った単語の一覧にする */
	function bracketTokens(text) {
		const tokens = [];
		for (const m of text.matchAll(/【([^】]*)】/g)) for (const t of m[1].split(/[、,，｜|/／\s　]+/)) {
			const trimmed = t.trim();
			if (trimmed) tokens.push(trimmed);
		}
		return tokens;
	}
	/**
	* 販売経験。【】内の「未」「半年～」「1年～」「3年～」「2年弱」などから判定。
	* 書いていなければ null（未記入）。
	*/
	function detectExperience(text) {
		const tokens = bracketTokens(text);
		if (tokens.some((t) => t === "未" || t.startsWith("未経験")) || text.includes("未経験")) return "未経験";
		let best = null;
		const rank = (e) => [
			"未経験",
			"1年未満",
			"1年以上",
			"3年以上"
		].indexOf(e);
		for (const t of tokens) {
			if (t.includes("月") && !/[ヶかケカ箇]月/.test(t)) continue;
			let e = null;
			const years = t.match(/(\d+(?:\.\d+)?)\s*年\s*([～〜~\-以弱強半]|$)/);
			if (years) {
				const n = Number(years[1]);
				e = n >= 3 ? "3年以上" : n >= 1 ? "1年以上" : "1年未満";
			} else if (/(^|[：:])半年/.test(t) || /(^|[：:])\d+\s*[ヶかケカ箇]月/.test(t)) e = "1年未満";
			if (e && (best === null || rank(e) > rank(best))) best = e;
		}
		return best;
	}
	var WORKDAY_RE = /週\s*([1-7１-７])(?:\s*日)?(?:\s*[〜~～\-－]\s*([1-7１-７]))?/g;
	var toHalf = (s) => String.fromCharCode(s.charCodeAt(0) >= 65296 ? s.charCodeAt(0) - 65248 : s.charCodeAt(0));
	/**
	* 勤務希望日数。「週3～4」のような幅は大きいほうの数字で分類する。
	* 【】内を優先し、無ければ本文全体から探す。
	*/
	function detectWorkday(text) {
		const max = maxWorkdayDigit([...text.matchAll(/【([^】]*)】/g)].map((m) => m[1]).join(" ")) || maxWorkdayDigit(text);
		if (!max) return null;
		if (max >= 5) return "週5";
		if (max >= 3) return "週3〜4";
		return "週1〜2";
	}
	function maxWorkdayDigit(text) {
		let max = 0;
		for (const m of text.matchAll(WORKDAY_RE)) max = Math.max(max, Number(toHalf(m[1])), m[2] ? Number(toHalf(m[2])) : 0);
		return max;
	}
	var CONSTRAINT_RULES = [
		["学生", /学生|高校生|大学生|専門学生|留学/],
		["扶養", /扶養/],
		["Wワーク", /[WＷ]ワーク|ダブルワーク|掛け?持ち/],
		["土日制限", /土・?日・?(祝日?)?\s*(NG|ＮＧ|不可|休|[×✕])|日・?祝日?\s*(NG|ＮＧ|不可|[×✕])|[土日]曜日?\s*(NG|ＮＧ|不可|休み|[×✕])|(^|[^0-9０-９土日月火水木金])[土日]\s*[×✕]|平日のみ/],
		["時短", /時短|\d+\s*時(\s*\d+\s*分?)?\s*(まで|以降|から)|時間(制限|指定)/],
		["短期", /短期/]
	];
	/**
	* 求人側の条件（「ラルフローレン応募（時短）」「ラルフ時短枠」）は本人の制約ではないので、
	* 判定の前に取り除く。
	*/
	var JOB_SIDE_RE = /[（(]\s*時短\s*[）)]|時短枠/g;
	/** 勤務条件の制約。Next Action全体からキーワードで拾う（複数該当あり） */
	function detectConstraints(text) {
		const own = text.replace(JOB_SIDE_RE, "");
		return CONSTRAINT_RULES.filter(([, re]) => re.test(own)).map(([c]) => c);
	}
	var LANGUAGE_RE = /(英|中国|韓国|台湾|広東|北京|フランス|仏|イタリア|スペイン|ドイツ|ポルトガル|タイ|ベトナム|タガログ|ネパール|ヒンディー|ロシア|インドネシア|アラビア|モンゴル|ミャンマー)語/g;
	var LANGUAGE_ALIAS = {
		台湾: "中国語",
		北京: "中国語",
		広東: "中国語",
		仏: "フランス語"
	};
	/** 話せる言語。【】内の「英語」「中国語」などから拾う（台湾語・広東語は中国語にまとめる） */
	function detectLanguages(text) {
		const inBracket = [...text.matchAll(/【([^】]*)】/g)].map((m) => m[1]).join(" ");
		const found = /* @__PURE__ */ new Set();
		for (const m of inBracket.matchAll(LANGUAGE_RE)) found.add(LANGUAGE_ALIAS[m[1]] ?? `${m[1]}語`);
		return [...found];
	}
	// src/lib/rows.ts
	var REQUIRED_COLUMNS = [
		"スタッフNo",
		"年齢",
		"性別",
		"住所",
		"面接日",
		"Next Action"
	];
	/**
	* シートには毎週同じ人を貼り足すことがあるので、「スタッフNo＋面接日」が同じ行は1人として扱い、
	* 下にある（＝あとから貼った、新しい）行を採用する。面接日が違えば再登録として別に数える。
	*/
	function parseRows(rows) {
		const byKey = /* @__PURE__ */ new Map();
		let skippedCount = 0;
		let duplicateCount = 0;
		rows.forEach((row, i) => {
			const r = rowToRegistrant(row);
			if (!r) {
				if (Object.values(row).some((v) => (v ?? "").trim() !== "")) skippedCount++;
				return;
			}
			const key = r.staffNo ? `${r.staffNo}|${r.interviewDate ? r.interviewDate.getTime() : ""}` : `row${i}`;
			if (byKey.has(key)) {
				duplicateCount++;
				byKey.delete(key);
			}
			byKey.set(key, r);
		});
		return {
			records: [...byKey.values()],
			skippedCount,
			duplicateCount
		};
	}
	/** Sheets APIが返す2次元配列（1行目が見出し）を、CSVと同じ形の行に直す */
	function parseSheetValues(values) {
		const [header = [], ...body] = values;
		const fields = header.map((h) => (h ?? "").trim());
		const missing = REQUIRED_COLUMNS.filter((c) => !fields.includes(c));
		if (missing.length > 0) throw new Error(`シートに必要な列が見つかりません：${missing.join("、")}。1行目が見出し行になっているか確認してください。`);
		return parseRows(body.map((cells) => Object.fromEntries(fields.map((f, i) => [f, cells[i] ?? ""]))));
	}
	function rowToRegistrant(row) {
		const ageText = (row["年齢"] ?? "").trim();
		if (!/^\d+$/.test(ageText)) return null;
		const nextAction = row["Next Action"] ?? "";
		const { pref, city, cityMerged } = splitAddress(row["住所"] ?? "");
		return {
			staffNo: (row["スタッフNo"] ?? "").trim(),
			age: Number(ageText),
			gender: (row["性別"] ?? "").trim() || "不明",
			segment: (row["セグメント"] ?? "").trim() || "未設定",
			pref,
			city,
			cityMerged,
			station: (row["最寄駅"] ?? "").trim(),
			interviewDate: parseDate(row["面接日"] ?? ""),
			workday: detectWorkday(nextAction),
			experience: detectExperience(nextAction),
			constraints: detectConstraints(nextAction),
			languages: detectLanguages(nextAction)
		};
	}
	/** 「神奈川県 相模原市　中央区」→ 県・区まで・市まで に分ける */
	function splitAddress(raw) {
		const parts = raw.trim().split(/[\s　]+/).filter(Boolean);
		if (parts.length === 0) return {
			pref: "不明",
			city: "不明",
			cityMerged: "不明"
		};
		const pref = parts[0];
		const rest = parts.slice(1);
		if (rest.length === 0) return {
			pref,
			city: "不明",
			cityMerged: "不明"
		};
		return {
			pref,
			city: rest.join(" "),
			cityMerged: rest[0].endsWith("郡") ? rest.slice(0, 2).join(" ") : rest[0]
		};
	}
	/** 「2026/10/7」「2026-10-07」の両方に対応 */
	function parseDate(raw) {
		const m = raw.trim().match(/^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})/);
		if (!m) return null;
		const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
		return Number.isNaN(d.getTime()) ? null : d;
	}
	var ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
	function toTransfer(r) {
		return {
			...r,
			records: r.records.map((x) => ({
				...x,
				interviewDate: x.interviewDate ? ymd(x.interviewDate) : null
			}))
		};
	}
	// src/lib/merge.ts
	var keyOf = (staffNo, date) => {
		const d = parseDate(date);
		const no = staffNo.trim();
		if (!no) return null;
		return `${no}|${d ? `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}` : date.trim()}`;
	};
	function mergeCsvIntoSheet(sheet, csv) {
		const csvHeader = (csv[0] ?? []).map((h) => (h ?? "").trim());
		const missing = REQUIRED_COLUMNS.filter((c) => !csvHeader.includes(c));
		if (missing.length > 0) throw new Error(`CSVに必要な列が見つかりません：${missing.join("、")}。管理表をそのままCSVにしたファイルか確認してください。`);
		const sheetHeader = sheet.length > 0 && sheet[0].some((h) => (h ?? "").trim() !== "") ? sheet[0].map((h) => (h ?? "").trim()) : csvHeader;
		const sheetMissing = REQUIRED_COLUMNS.filter((c) => !sheetHeader.includes(c));
		if (sheetMissing.length > 0) throw new Error(`シートの1行目に必要な見出しがありません：${sheetMissing.join("、")}`);
		const width = sheetHeader.length;
		const body = sheet.slice(1).map((row) => Array.from({ length: width }, (_, i) => row[i] ?? ""));
		const col = (name) => sheetHeader.indexOf(name);
		const noCol = col("スタッフNo");
		const dateCol = col("面接日");
		const ageCol = col("年齢");
		const index = /* @__PURE__ */ new Map();
		body.forEach((row, i) => {
			const k = keyOf(row[noCol], row[dateCol]);
			if (k) index.set(k, i);
		});
		const csvCol = sheetHeader.map((h) => csvHeader.indexOf(h));
		const ignoredColumns = csvHeader.filter((h) => h && !sheetHeader.includes(h));
		let added = 0;
		let updated = 0;
		let skipped = 0;
		for (const raw of csv.slice(1)) {
			const row = csvCol.map((ci) => ci >= 0 ? raw[ci] ?? "" : "");
			if (!row[noCol].trim() && !/^\d+$/.test(row[ageCol].trim())) {
				if (row.some((v) => v.trim() !== "")) skipped++;
				continue;
			}
			const k = keyOf(row[noCol], row[dateCol]);
			const at = k ? index.get(k) : void 0;
			if (at !== void 0) {
				body[at] = body[at].map((old, i) => csvCol[i] >= 0 ? row[i] : old);
				updated++;
			} else {
				body.push(row);
				if (k) index.set(k, body.length - 1);
				added++;
			}
		}
		return {
			values: [sheetHeader, ...body],
			added,
			updated,
			skipped,
			ignoredColumns
		};
	}
	// src/server/lib.ts
	function buildPayload(values) {
		return toTransfer(parseSheetValues(values));
	}
	exports.buildPayload = buildPayload;
	exports.mergeCsvIntoSheet = mergeCsvIntoSheet;
	return exports;
})({});
