/**
 * メール CTA 用の絶対 URL を組み立てる。
 * process.env.APP_BASE_URL を基準にする。末尾スラッシュの重複を防ぐ。
 */
export function getAppBaseUrl(): string {
  const url = process.env.APP_BASE_URL?.trim();
  if (url) {
    return url.replace(/\/$/, "");
  }
  // ローカル開発（APP_ENV=development）のみlocalhostフォールバックを許可し、
  // preview・production・未設定時は無効なlocalhost CTAリンク送信を防ぐためfail-closedで拒否する。
  if (process.env.APP_ENV === "development") {
    return "http://localhost:5173";
  }
  throw new Error("APP_BASE_URLが正しく設定されていません");
}

export function buildEmailUrl(path: string): string {
  const base = getAppBaseUrl();
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}
