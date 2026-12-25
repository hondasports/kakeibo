import { v } from "convex/values";
import type { Infer } from "convex/values";
import { internalMutation, query } from "./_generated/server";
import { requireActiveSystemAdminTokenIdentifier } from "./lib/systemAdminAuth";
import { transactionalEmailTypeValidator } from "./email/model";
import {
  adminNotificationSettingItemValidator,
  notificationChannelValidator,
} from "./notifications/model";
import {
  createNotificationAdminMutationDeps,
  createNotificationAdminQueryDeps,
} from "../lib/convex/notifications/notificationDeps";
import {
  listNotificationSettings as listNotificationSettingsUsecase,
  updateNotificationSetting as updateNotificationSettingUsecase,
} from "../lib/usecase/notifications/adminSettings";

const listResultValidator = v.object({
  items: v.array(adminNotificationSettingItemValidator),
});

export const getNotificationSettings = query({
  args: {},
  returns: listResultValidator,
  handler: async (ctx) => {
    const tokenIdentifier = await requireActiveSystemAdminTokenIdentifier(ctx);
    return (await listNotificationSettingsUsecase(
      createNotificationAdminQueryDeps(ctx),
      tokenIdentifier,
    )) as Infer<typeof listResultValidator>;
  },
});

export const updateNotificationSetting = internalMutation({
  args: {
    type: transactionalEmailTypeValidator,
    channel: notificationChannelValidator,
    enabled: v.boolean(),
    reason: v.string(),
    confirmMandatoryEmailDisable: v.optional(v.boolean()),
  },
  returns: v.object({
    changed: v.boolean(),
    enabled: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const tokenIdentifier = await requireActiveSystemAdminTokenIdentifier(ctx);
    return await updateNotificationSettingUsecase(createNotificationAdminMutationDeps(ctx), {
      tokenIdentifier,
      type: args.type,
      channel: args.channel,
      enabled: args.enabled,
      reason: args.reason,
      confirmMandatoryEmailDisable: args.confirmMandatoryEmailDisable,
    });
  },
});
