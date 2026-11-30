import type { TransferPayload } from "./rows";

/*
 * Apps Script のページの中で動いているときだけ使える google.script.run を、
 * Promise（結果を待てる形）で呼べるようにする。
 */

interface Runner {
  withSuccessHandler(f: (v: unknown) => void): Runner;
  withFailureHandler(f: (e: Error) => void): Runner;
  [fn: string]: unknown;
}

declare global {
  interface Window {
    google?: { script?: { run: Runner } };
  }
}

export const isGas = () => typeof window !== "undefined" && !!window.google?.script?.run;

function call<T>(fn: string, ...args: unknown[]): Promise<T> {
  return new Promise((resolve, reject) => {
    const runner = window.google!.script!.run.withSuccessHandler((v) => resolve(v as T)).withFailureHandler((e) =>
      reject(new Error(e?.message ?? String(e))),
    );
    (runner[fn] as (...a: unknown[]) => void)(...args);
  });
}

export type GasData = TransferPayload & { canUpload: boolean };

export interface UploadResult {
  added: number;
  updated: number;
  skipped: number;
  ignoredColumns: string[];
}

export const fetchGasData = () => call<GasData>("getData");
export const uploadCsvToSheet = (values: string[][], fileName: string) =>
  call<UploadResult>("uploadCsv", values, fileName);
