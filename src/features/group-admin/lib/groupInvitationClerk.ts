import { buildInvitationFallbackUrl as buildInvitationFallbackUrlDomain } from "../../../../lib/domain/groups/clerkInvitations";

export type ClerkSignUpResult = {
  error?: unknown;
  missingFields?: string[];
  status?: string | null;
};

type ClerkSsoResult = {
  error?: unknown;
};

export type ClerkSignUp = ClerkSignUpResult & {
  sso: (params: {
    redirectCallbackUrl: string;
    redirectUrl: string;
    strategy: "oauth_google";
  }) => Promise<ClerkSignUpResult>;
  finalize: (params: {
    navigate: (params: { decorateUrl: (url: string) => string }) => void;
  }) => Promise<{ error?: unknown }>;
  ticket: (params: { ticket: string }) => Promise<ClerkSignUpResult>;
  update: (params: { firstName?: string; lastName?: string }) => Promise<ClerkSignUpResult>;
};

export type ClerkSignIn = {
  sso: (params: {
    redirectCallbackUrl: string;
    redirectUrl: string;
    strategy: "oauth_google";
  }) => Promise<ClerkSsoResult>;
};

export const CLERK_STATUS_SIGN_IN = "sign_in";

export const firstNameFieldNames = new Set(["firstName", "first_name"]);
export const lastNameFieldNames = new Set(["lastName", "last_name"]);
const passwordFieldNames = new Set(["password"]);

export function getMissingFields(
  signUpResult: ClerkSignUpResult | undefined,
  signUp: ClerkSignUpResult,
) {
  return signUpResult?.missingFields ?? signUp.missingFields ?? [];
}

export function hasSupportedProfileFields(fields: string[]) {
  return fields.some((field) => firstNameFieldNames.has(field) || lastNameFieldNames.has(field));
}

export function hasPasswordField(fields: string[]) {
  return fields.some((field) => passwordFieldNames.has(field));
}

/** Clerkエラー本体の直接メッセージを返す。 */
function collectDirectClerkErrorMessages(error: { longMessage?: unknown; message?: unknown }) {
  const messages: string[] = [];
  if (typeof error.message === "string") {
    messages.push(error.message);
  }
  if (typeof error.longMessage === "string") {
    messages.push(error.longMessage);
  }
  return messages;
}

/** Clerkエラー1件のcodeとメッセージを返す。 */
function collectNestedClerkErrorMessages(item: unknown) {
  if (!item || typeof item !== "object") return [];
  const clerkError = item as { code?: unknown; longMessage?: unknown; message?: unknown };
  const messages: string[] = [];
  if (typeof clerkError.code === "string") {
    messages.push(clerkError.code);
  }
  if (typeof clerkError.message === "string") {
    messages.push(clerkError.message);
  }
  if (typeof clerkError.longMessage === "string") {
    messages.push(clerkError.longMessage);
  }
  return messages;
}

/** Clerkエラーから判定用の文字列を順序どおり集める。 */
export function collectClerkErrorMessages(error: unknown) {
  if (typeof error === "string") {
    return [error];
  }

  if (!error || typeof error !== "object") {
    return [];
  }

  const maybeError = error as {
    errors?: unknown;
    longMessage?: unknown;
    message?: unknown;
  };
  const messages = collectDirectClerkErrorMessages(maybeError);
  if (Array.isArray(maybeError.errors)) {
    for (const item of maybeError.errors) {
      messages.push(...collectNestedClerkErrorMessages(item));
    }
  }

  return messages;
}

export function isExistingAccountInvitationError(error: unknown) {
  const message = collectClerkErrorMessages(error).join(" ").toLowerCase();
  return message.includes("account already exists") && message.includes("sign in");
}

export function buildInvitationFallbackUrl(token: string | null) {
  return buildInvitationFallbackUrlDomain(token);
}

/**
 * signUp.update のエラーから first_name / last_name 各フィールド向けの
 * メッセージを取り出す。paramName が一致しない項目は返さない（全体Alert側に委ねる）。
 */
type ProfileFieldErrors = { firstName?: string; lastName?: string };

/** Clerkエラー項目の対象フィールド名を読み取る。 */
function readClerkErrorParamName(item: unknown) {
  if (!item || typeof item !== "object") return "";
  const clerkError = item as { meta?: { paramName?: unknown } };
  return typeof clerkError.meta?.paramName === "string" ? clerkError.meta.paramName : "";
}

/** Clerkエラー項目の表示候補メッセージを読み取る。 */
function readClerkErrorRawMessage(item: unknown) {
  if (!item || typeof item !== "object") return undefined;
  const clerkError = item as { longMessage?: unknown; message?: unknown };
  return typeof clerkError.longMessage === "string" && clerkError.longMessage !== ""
    ? clerkError.longMessage
    : typeof clerkError.message === "string" && clerkError.message !== ""
      ? clerkError.message
      : undefined;
}

/** 姓名どちらかのフィールドエラーをアプリ文言で記録する。 */
function assignProfileFieldError(
  result: ProfileFieldErrors,
  paramName: string,
  rawMessage: string | undefined,
) {
  if (firstNameFieldNames.has(paramName)) {
    // Clerkの文言は英語のことが多いため、表示はアプリ側の文言に寄せる（生文言は開発時のみ）
    result.firstName =
      import.meta.env.DEV && rawMessage
        ? `名を確認してください（${rawMessage}）`
        : "名を確認してください";
    return;
  }
  if (lastNameFieldNames.has(paramName)) {
    result.lastName =
      import.meta.env.DEV && rawMessage
        ? `姓を確認してください（${rawMessage}）`
        : "姓を確認してください";
  }
}

/**
 * signUp.update のエラーから first_name / last_name 各フィールド向けの
 * メッセージを取り出す。paramName が一致しない項目は返さない（全体Alert側に委ねる）。
 */
export function extractProfileFieldErrors(error: unknown): ProfileFieldErrors {
  const result: ProfileFieldErrors = {};
  if (!error || typeof error !== "object") {
    return result;
  }
  const errors = (error as { errors?: unknown }).errors;
  if (!Array.isArray(errors)) {
    return result;
  }
  for (const item of errors) {
    assignProfileFieldError(result, readClerkErrorParamName(item), readClerkErrorRawMessage(item));
  }
  return result;
}
