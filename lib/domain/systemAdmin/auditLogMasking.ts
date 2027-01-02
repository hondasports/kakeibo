/**
 * システム管理の監査ログに残すメールアドレスの伏せ方（#2058）。
 * 監査ログは退会後も消さないため、アドレスの写しを持たない。対象は targetId から、元の記録がある間だけたどれる。
 */
import { maskEmailAddresses } from "../common/maskEmail";

/** 人の表示名か自由入力で、メールアドレスが入りうる項目。 */
const MASKED_FIELDS = [
  "targetDisplayNameSnapshot",
  "sourceUserDisplayNameSnapshot",
  "reason",
] as const;

type MaskedFields = Partial<Record<(typeof MASKED_FIELDS)[number], string>>;

/** 伏せると変わる項目だけを返す。無ければ null。 */
export function maskAuditLogEmails(fields: MaskedFields): MaskedFields | null {
  const changed: MaskedFields = {};
  for (const key of MASKED_FIELDS) {
    const value = fields[key];
    if (value === undefined) continue;
    const masked = maskEmailAddresses(value);
    if (masked !== value) changed[key] = masked;
  }
  return Object.keys(changed).length > 0 ? changed : null;
}
