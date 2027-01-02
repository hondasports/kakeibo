/**
 * システム管理の監査ログに残すメールアドレスの伏せ方（#2058）。
 * 監査ログは退会後も消さないため、アドレスの写しを持たない。対象は ID から、元の記録がある間だけたどれる。
 */
import { maskEmailsInText, maskNameOrEmail } from "../common/maskEmail";

/** メールアドレスが入りうる項目と伏せ方。表示名は全体がアドレスのことがあり、理由は文として扱う。 */
const MASKERS = {
  targetDisplayNameSnapshot: maskNameOrEmail,
  sourceUserDisplayNameSnapshot: maskNameOrEmail,
  reason: maskEmailsInText,
} as const;

type MaskedField = keyof typeof MASKERS;
type MaskedFields = Partial<Record<MaskedField, string>>;

/** 伏せると変わる項目だけを返す。無ければ null。 */
export function maskAuditLogEmails(fields: MaskedFields): MaskedFields | null {
  const changed: MaskedFields = {};
  for (const key of Object.keys(MASKERS) as MaskedField[]) {
    const value = fields[key];
    if (value === undefined) continue;
    const masked = MASKERS[key](value);
    if (masked !== value) changed[key] = masked;
  }
  return Object.keys(changed).length > 0 ? changed : null;
}
