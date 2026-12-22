import { ConvexError } from "convex/values";
import type { TransactionalEmailType } from "../../email/model";
import {
  NOTIFICATION_CATALOG,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_CHANNEL_LABELS,
  defaultNotificationEnabled,
  getNotificationCatalogEntry,
  isMandatoryEmailType,
  supportsNotificationChannel,
  type NotificationChannel,
} from "../../domain/notifications/model";
import {
  getNormalizeReasonErrorMessage,
  normalizeSystemAdminReason,
} from "../../domain/systemAdmin/reason";
import { requireSystemAdminActor } from "../systemAdmin/actor";
import type { NotificationAdminMutationDeps, NotificationAdminQueryDeps } from "./deps";

type AdminNotificationSettingItem = {
  type: TransactionalEmailType;
  channel: NotificationChannel;
  typeLabel: string;
  channelLabel: string;
  mandatory: boolean;
  enabled: boolean;
  configured: boolean;
  updatedAt?: number;
};

type AdminNotificationSettingsList = {
  items: AdminNotificationSettingItem[];
};

export async function listNotificationSettings(
  deps: NotificationAdminQueryDeps,
  tokenIdentifier: string,
): Promise<AdminNotificationSettingsList> {
  await requireSystemAdminActor(deps, tokenIdentifier);
  const stored = new Map(
    (await deps.settings.listAll(NOTIFICATION_CATALOG.length * 2)).map((setting) => [
      `${setting.type}:${setting.channel}`,
      setting,
    ]),
  );
  const items: AdminNotificationSettingItem[] = [];
  for (const entry of NOTIFICATION_CATALOG) {
    for (const channel of NOTIFICATION_CHANNELS) {
      if (!supportsNotificationChannel(entry.type, channel)) continue;
      const setting = stored.get(`${entry.type}:${channel}`);
      items.push({
        type: entry.type,
        channel,
        typeLabel: entry.label,
        channelLabel: NOTIFICATION_CHANNEL_LABELS[channel],
        mandatory: entry.mandatory,
        enabled: setting?.enabled ?? defaultNotificationEnabled(entry.type, channel),
        configured: setting !== undefined,
        ...(setting ? { updatedAt: setting.updatedAt } : {}),
      });
    }
  }
  return { items };
}

type UpdateNotificationSettingArgs = {
  tokenIdentifier: string;
  type: TransactionalEmailType;
  channel: NotificationChannel;
  enabled: boolean;
  reason: string;
  confirmMandatoryEmailDisable?: boolean;
};

type SystemAdminActor = Awaited<ReturnType<typeof requireSystemAdminActor>>;

/** 通知channel・理由・必須メール無効化確認を検証する。 */
function validateNotificationSettingUpdate(args: UpdateNotificationSettingArgs): string {
  if (!supportsNotificationChannel(args.type, args.channel)) {
    throw new ConvexError("この通知種別は指定されたチャネルに対応していません");
  }

  const reasonResult = normalizeSystemAdminReason(args.reason);
  if (!reasonResult.success) {
    throw new ConvexError(getNormalizeReasonErrorMessage(reasonResult.error));
  }

  if (
    args.channel === "email" &&
    isMandatoryEmailType(args.type) &&
    !args.enabled &&
    args.confirmMandatoryEmailDisable !== true
  ) {
    throw new ConvexError("必須メールを無効化するには明示的な確認が必要です");
  }
  return reasonResult.reason;
}

/** 通知設定を既存行の更新または新規挿入で保存する。 */
async function saveNotificationSetting(args: {
  deps: NotificationAdminMutationDeps;
  input: UpdateNotificationSettingArgs;
  actor: SystemAdminActor;
  existing: Awaited<ReturnType<NotificationAdminMutationDeps["settings"]["findByTypeAndChannel"]>>;
  now: number;
}): Promise<void> {
  const { deps, input, actor, existing, now } = args;
  if (existing) {
    await deps.settings.patch(existing.id, {
      enabled: input.enabled,
      updatedByUserId: actor.user.docId,
      updatedAt: now,
    });
    return;
  }
  await deps.settings.insert({
    type: input.type,
    channel: input.channel,
    enabled: input.enabled,
    updatedByUserId: actor.user.docId,
    updatedAt: now,
  });
}

/** 通知設定変更の監査ログを記録する。 */
async function recordNotificationSettingAudit(args: {
  deps: NotificationAdminMutationDeps;
  input: UpdateNotificationSettingArgs;
  actor: SystemAdminActor;
  reason: string;
  before: boolean;
  now: number;
}): Promise<void> {
  const { deps, input, actor, reason, before, now } = args;
  const entry = getNotificationCatalogEntry(input.type);
  await deps.auditLogs.insert({
    action: "system_admin_notification_setting_changed",
    actorType: "system_admin",
    actorUserId: actor.user.docId,
    targetKind: "notification_setting",
    targetId: `${input.type}:${input.channel}`,
    targetDisplayNameSnapshot: `${entry.label}（${NOTIFICATION_CHANNEL_LABELS[input.channel]}）`,
    reason,
    beforeNotificationEnabled: before,
    afterNotificationEnabled: input.enabled,
    result: "success",
    createdAt: now,
  });
}

/** 管理者操作として通知設定を変更し、監査ログを残す。 */
export async function updateNotificationSetting(
  deps: NotificationAdminMutationDeps,
  args: UpdateNotificationSettingArgs,
): Promise<{ changed: boolean; enabled: boolean }> {
  const actor = await requireSystemAdminActor(deps, args.tokenIdentifier);
  const reason = validateNotificationSettingUpdate(args);

  const now = Date.now();
  const existing = await deps.settings.findByTypeAndChannel(args.type, args.channel);
  const before = existing?.enabled ?? defaultNotificationEnabled(args.type, args.channel);
  if (before === args.enabled) {
    return { changed: false, enabled: args.enabled };
  }

  await saveNotificationSetting({ deps, input: args, actor, existing, now });
  await recordNotificationSettingAudit({
    deps,
    input: args,
    actor,
    reason,
    before,
    now,
  });
  return { changed: true, enabled: args.enabled };
}
