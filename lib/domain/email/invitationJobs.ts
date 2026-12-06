import type { InvitationEmailType } from "./model";

/**
 * 招待メールの送信ジョブを招待IDで突き合わせるための businessDedupeKey。
 * suffix は初回=`initial`、再送=`resend:<時刻>`。前方一致（invitationEmailJobKeyPrefix）で最新を探す。
 */
export function invitationEmailJobKeyPrefix(
  clerkInvitationId: string,
  type: InvitationEmailType = "service_invitation",
): string {
  return `${type}:${clerkInvitationId}:`;
}

export function invitationEmailJobKey(
  clerkInvitationId: string,
  suffix: string,
  type: InvitationEmailType = "service_invitation",
): string {
  return `${invitationEmailJobKeyPrefix(clerkInvitationId, type)}${suffix}`;
}

/**
 * 1つの招待に作れる送信ジョブ（初回 + 再送）の上限。
 * 最新の送信状況は、この件数以内の全ジョブから選ぶため、上限を超える再送を拒否して件数を抑える。
 */
export const MAX_INVITATION_EMAIL_JOBS = 30;

export type InvitationOpenEmailJobs = {
  cancelOpen(clerkInvitationId: string, now: number): Promise<number>;
};
