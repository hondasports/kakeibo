/** Clerk invitation に共通の有効日数。Clerk側のnotifyは無効化し、同じ期限をResend側の案内にも使う。 */
export const CLERK_INVITATION_EXPIRES_IN_DAYS = 7;

/** Clerk invitation の状態遷移。グループ招待の内部記録とシステム招待のClerk側状態が共有する。 */
export const CLERK_INVITATION_STATUSES = ["pending", "accepted", "revoked", "expired"] as const;
export type ClerkInvitationStatus = (typeof CLERK_INVITATION_STATUSES)[number];

export const INVITATION_ACCEPT_PATH = "/group/invitations/accept";
/** 管理者がシステムへ招待した人の受け入れ画面。グループ招待の受け入れ画面とは別。 */
export const SERVICE_INVITATION_ACCEPT_PATH = "/invitations/accept";

type InvitationRedirectError = "invalid_url" | "invalid_protocol" | "invalid_path" | "not_allowed";

type BuildInvitationRedirectUrlResult =
  | { success: true; redirectUrl: string }
  | { success: false; error: InvitationRedirectError };

type InvitationRedirectOptions = {
  /** localhost / 127.0.0.1 を許可するか。APP_ENV=development の deployment だけ true にする */
  allowLocalhost?: boolean;
};

/**
 * 招待リンクの戻り先 origin を判定する。
 * 第三者が登録できるホスト名（kakeibo-*.vercel.app 等）は許可しないため、
 * 設定済み origin との完全一致、または開発時の localhost だけを通す（コードに許可 origin を埋め込まない）。
 */
export function isAllowedRedirectOrigin(
  url: URL,
  configuredOrigins: string[],
  options: InvitationRedirectOptions = {},
): boolean {
  // localhost 系は設定済み origin より先に判定し、allowLocalhost でなければ設定値に含まれていても拒否する
  const isLocalhost = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (isLocalhost) {
    return (
      Boolean(options.allowLocalhost) && (url.protocol === "http:" || url.protocol === "https:")
    );
  }

  return configuredOrigins.includes(url.origin);
}

export function buildInvitationRedirectUrl(
  rawRedirectUrl: string,
  token: string,
  configuredOrigins: string[],
  options: InvitationRedirectOptions = {},
): BuildInvitationRedirectUrlResult {
  let url: URL;
  try {
    url = new URL(rawRedirectUrl);
  } catch {
    return { success: false, error: "invalid_url" };
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { success: false, error: "invalid_protocol" };
  }
  if (url.username || url.password || url.hash || url.pathname !== INVITATION_ACCEPT_PATH) {
    return { success: false, error: "invalid_path" };
  }
  if (!isAllowedRedirectOrigin(url, configuredOrigins, options)) {
    return { success: false, error: "not_allowed" };
  }

  url.searchParams.set("token", token);
  return { success: true, redirectUrl: url.toString() };
}

/**
 * システム招待の戻り先URLを検証して返す。グループ招待と同じ origin 制限を使い、パスだけが異なる。
 * tokenは付けない（招待の特定はClerkのticketが行う）。
 */
export function buildServiceInvitationRedirectUrl(
  rawRedirectUrl: string,
  configuredOrigins: string[],
  options: InvitationRedirectOptions = {},
): BuildInvitationRedirectUrlResult {
  let url: URL;
  try {
    url = new URL(rawRedirectUrl);
  } catch {
    return { success: false, error: "invalid_url" };
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { success: false, error: "invalid_protocol" };
  }
  if (
    url.username ||
    url.password ||
    url.hash ||
    url.search ||
    url.pathname !== SERVICE_INVITATION_ACCEPT_PATH
  ) {
    return { success: false, error: "invalid_path" };
  }
  if (!isAllowedRedirectOrigin(url, configuredOrigins, options)) {
    return { success: false, error: "not_allowed" };
  }
  return { success: true, redirectUrl: url.toString() };
}

/**
 * カンマ区切りの origin 文字列から、正規化された origin 配列を返す。
 * 不正な URL が含まれている場合は Error を投げる。
 */
export function parseAllowedRedirectOrigins(raw: string): string[] {
  const origins = raw
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  return origins.map((origin) => {
    try {
      return new URL(origin).origin;
    } catch {
      throw new Error("INVITATION_REDIRECT_ORIGINS contains an invalid URL");
    }
  });
}

export function buildClerkInvitationParams(
  emailAddress: string,
  redirectUrl: string,
  groupId: string,
  token: string,
) {
  return {
    emailAddress,
    redirectUrl,
    ignoreExisting: true,
    notify: false,
    expiresInDays: CLERK_INVITATION_EXPIRES_IN_DAYS,
    publicMetadata: {
      groupId,
      token,
    },
  };
}

export function buildInvitationFallbackUrl(token: string | null): string {
  return token
    ? `${INVITATION_ACCEPT_PATH}?token=${encodeURIComponent(token)}`
    : INVITATION_ACCEPT_PATH;
}

const invitationRedirectErrorMessages: Record<InvitationRedirectError, string> = {
  invalid_url: "招待リンクの戻り先URLが不正です",
  invalid_protocol: "招待リンクの戻り先URLが不正です",
  invalid_path: "招待リンクの戻り先URLが不正です",
  not_allowed: "招待リンクの戻り先URLが許可されていません",
};

/** 招待リダイレクトエラーをユーザー向けメッセージに変換する */
export function getInvitationRedirectErrorMessage(error: InvitationRedirectError): string {
  return invitationRedirectErrorMessages[error];
}
