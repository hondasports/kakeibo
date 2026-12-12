/**
 * メール CTA 用の絶対 URL を組み立てる。
 * process.env.APP_BASE_URL を基準にする。末尾スラッシュの重複を防ぐ。
 */
export function getAppBaseUrl(): string {
  const url = process.env.APP_BASE_URL;
  if (url) {
    return url.replace(/\/$/, "");
  }
  // 本番でlocalhostのCTAリンクを送るとリンクが全て無効になるため、fail-closedで拒否する。
  // 非PROD（development・未設定）はローカル開発用にlocalhostフォールバックを残す。
  if (process.env.APP_ENV === "production") {
    throw new Error("APP_BASE_URLが正しく設定されていません");
  }
  return "http://localhost:5173";
}

export function buildEmailUrl(path: string): string {
  const base = getAppBaseUrl();
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}
