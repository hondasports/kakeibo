/**
 * メール CTA 用の絶対 URL を組み立てる。
 * process.env.APP_BASE_URL を基準にする。末尾スラッシュの重複を防ぐ。
 */
export function getAppBaseUrl(): string {
  const url = process.env.APP_BASE_URL?.trim();
  if (url) {
    return url.replace(/\/$/, "");
  }
  // ローカル開発（APP_ENV=development かつ共有デプロイでない場合）のみlocalhostフォールバックを許可し、
  // Preview（APP_DISPLAY_ENV=preview）・Production・APP_ENV未設定時はfail-closedで拒否する。
  // APP_DISPLAY_ENVは機能実行モードの切替には使わないが、共有Previewでのlocalhostフォールバック抑止にのみ参照する。
  if (
    process.env.APP_ENV === "development" &&
    process.env.APP_DISPLAY_ENV !== "preview" &&
    process.env.APP_DISPLAY_ENV !== "production"
  ) {
    return "http://localhost:5173";
  }
  throw new Error("APP_BASE_URLが正しく設定されていません");
}

export function buildEmailUrl(path: string): string {
  const base = getAppBaseUrl();
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}
