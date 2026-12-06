/**
 * 招待メールに載せてよい招待者表示名を決める。
 * displayName にはメールアドレスがfallbackで入ることがあるため、外部送信前にメールアドレス形式を除外する。
 */
import { validateInvitationEmail } from "./email";

export function resolveGroupInvitationInviterName(args: {
  displayName?: string;
  email?: string;
}): string | undefined {
  const displayName = args.displayName?.trim();
  if (!displayName) return undefined;

  const normalizedDisplayName = displayName.toLowerCase();
  const normalizedEmail = args.email?.trim().toLowerCase();
  if (normalizedEmail && normalizedDisplayName === normalizedEmail) return undefined;
  if (validateInvitationEmail(displayName).success) return undefined;

  return displayName;
}
