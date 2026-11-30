import { GOOGLE_CLIENT_ID, SHEET_ID, SHEET_RANGE } from "../config";

/*
 * Googleログイン → スプレッドシートを読む。
 * ログインした本人の権限で読むので、シートを見られる人（staff-b.com）しかデータを取れない。
 * 受け取った「アクセストークン」（1時間だけ有効な通行証）はメモリに置くだけで保存しない。
 */

const SCOPE = "https://www.googleapis.com/auth/spreadsheets.readonly";

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface TokenClient {
  requestAccessToken: (o?: { prompt?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (c: {
            client_id: string;
            scope: string;
            hd?: string;
            callback: (r: TokenResponse) => void;
            error_callback?: (e: { type: string; message?: string }) => void;
          }) => TokenClient;
        };
      };
    };
  }
}

export const googleEnabled = GOOGLE_CLIENT_ID !== "";

let scriptPromise: Promise<void> | null = null;
let token: { value: string; expiresAt: number } | null = null;

function loadScript(): Promise<void> {
  if (window.google?.accounts) return Promise.resolve();
  scriptPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      scriptPromise = null;
      reject(new Error("Googleのログイン部品を読み込めませんでした。ネットワークを確認してください。"));
    };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

/** ログイン画面（ポップアップ）を出して通行証をもらう。ボタンを押した直後に呼ぶこと（ポップアップがブロックされるため） */
async function getToken(): Promise<string> {
  if (token && token.expiresAt > Date.now() + 60_000) return token.value;
  await loadScript();
  return new Promise((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: SCOPE,
      hd: "staff-b.com",
      callback: (r) => {
        if (r.error || !r.access_token) {
          reject(new Error(r.error === "access_denied" ? "Googleでの許可がキャンセルされました。" : `ログインに失敗しました（${r.error}）`));
          return;
        }
        token = { value: r.access_token, expiresAt: Date.now() + (r.expires_in ?? 3600) * 1000 };
        resolve(r.access_token);
      },
      error_callback: (e) =>
        reject(new Error(e.type === "popup_closed" ? "ログイン画面が閉じられました。" : "ログイン画面を開けませんでした。ポップアップのブロックを解除してください。")),
    });
    client.requestAccessToken({ prompt: token ? "" : undefined });
  });
}

/** シートの中身を、1行目が見出しの2次元配列で取ってくる */
export async function fetchSheetValues(): Promise<string[][]> {
  const accessToken = await getToken();
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values/${encodeURIComponent(SHEET_RANGE)}?majorDimension=ROWS`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (res.status === 401) {
    token = null;
    throw new Error("ログインの有効期限が切れました。もう一度読み込んでください。");
  }
  if (res.status === 403) {
    throw new Error("このシートを見る権限がありません。staff-b.com のアカウントでログインしているか確認してください。");
  }
  if (res.status === 404) throw new Error("シートが見つかりません。シートが削除・移動されていないか確認してください。");
  if (!res.ok) throw new Error(`シートを読み込めませんでした（エラー ${res.status}）`);
  const body = (await res.json()) as { values?: string[][] };
  return body.values ?? [];
}
