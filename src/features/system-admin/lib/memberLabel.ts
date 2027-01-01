import { resolveUserDisplayLabel } from "../../../../lib/domain/users/displayName";

type MemberIdentity = { displayName?: string | null; email?: string | null };

const MEMBER_FALLBACK_LABEL = "ユーザー";
const EMAIL_MISSING_TEXT = "email未登録";

/** 管理画面で利用者を示すラベル。表示名、メールアドレス、既定のラベルの順に使える値を返す。 */
export function resolveMemberLabel(user: MemberIdentity): string {
  return resolveUserDisplayLabel(user, MEMBER_FALLBACK_LABEL);
}

/** ラベルの脇に添えるメールアドレス。ラベルがすでにメールアドレスなら、重ねないため null を返す。 */
export function resolveMemberEmailDetail(user: MemberIdentity): string | null {
  const email = user.email?.trim();
  if (email && resolveMemberLabel(user) === email) return null;
  return email || EMAIL_MISSING_TEXT;
}

/** 確認ダイアログなどで対象を示す文言。メールアドレスを添える必要があるときだけ括弧で添える。 */
export function describeMember(user: MemberIdentity): string {
  const label = resolveMemberLabel(user);
  const emailDetail = resolveMemberEmailDetail(user);
  return emailDetail === null ? label : `${label}（${emailDetail}）`;
}
