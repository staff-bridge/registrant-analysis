export type Workday = "週5" | "週3〜4" | "週1〜2";
export type Experience = "未経験" | "1年未満" | "1年以上" | "3年以上";
export type Constraint = "学生" | "扶養" | "Wワーク" | "土日制限" | "時短" | "短期";

export const WORKDAYS: Workday[] = ["週5", "週3〜4", "週1〜2"];
export const EXPERIENCES: Experience[] = ["未経験", "1年未満", "1年以上", "3年以上"];
export const CONSTRAINTS: Constraint[] = ["学生", "扶養", "Wワーク", "土日制限", "時短", "短期"];

/**
 * 1人分の登録データ。
 * 個人情報保護のため、氏名（スタッフ列）は読み込まない。この型に氏名を足さないこと。
 */
export interface Registrant {
  staffNo: string;
  age: number;
  gender: string;
  segment: string;
  pref: string;
  /** 区まで含めた市区町村（例: 相模原市 中央区） */
  city: string;
  /** 市でまとめた名前（例: 相模原市） */
  cityMerged: string;
  station: string;
  interviewDate: Date | null;
  workday: Workday | null;
  experience: Experience | null;
  constraints: Constraint[];
  languages: string[];
  /** 外国籍の記載があれば国名（国がわからなければ「不明」）。記載なしは null */
  country: string | null;
  /** 在留資格（技人国・永住者など）。記載なしは null */
  visa: string | null;
}
