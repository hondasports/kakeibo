"use node";

import { action } from "./_generated/server";
import { internal } from "./_generated/api";
import { v, type Infer } from "convex/values";
import {
  systemAdminMembershipOperationValidator,
  systemAdminRoleOperationValidator,
} from "../lib/convex/systemAdmin/validators";
import { groupRoleValidator } from "./groups/validators";
import { transactionalEmailTypeValidator } from "./email/model";
import { notificationChannelValidator } from "./notifications/model";
import { SYSTEM_ADMIN_STATUSES } from "../lib/domain/systemAdmin/systemAdminStore";
import { runSystemAdminReverifiedOperation } from "./systemAdminReverification";
import {
  strictReverificationHintValidator,
  type StrictReverificationHint,
} from "./lib/strictReverificationHint";

const [activeSystemAdminStatus, revokedSystemAdminStatus] = SYSTEM_ADMIN_STATUSES;

const grantResultValidator = v.object({
  status: v.literal(activeSystemAdminStatus),
  regranted: v.boolean(),
});
const revokeResultValidator = v.object({ status: v.literal(revokedSystemAdminStatus) });
const membershipResultValidator = v.object({
  operation: systemAdminMembershipOperationValidator,
  status: v.literal("success"),
});
const notificationSettingResultValidator = v.object({
  changed: v.boolean(),
  enabled: v.boolean(),
});

export const grantSystemAdmin = action({
  args: {
    targetUserId: v.id("users"),
    reason: v.string(),
    sessionToken: v.string(),
  },
  returns: v.union(grantResultValidator, strictReverificationHintValidator),
  handler: async (
    ctx,
    args,
  ): Promise<Infer<typeof grantResultValidator> | StrictReverificationHint> =>
    await runSystemAdminReverifiedOperation(ctx, args, async (writeArgs) =>
      ctx.runMutation(internal.systemAdmins.grantSystemAdmin, writeArgs),
    ),
});

export const revokeSystemAdmin = action({
  args: {
    targetUserId: v.id("users"),
    reason: v.string(),
    sessionToken: v.string(),
  },
  returns: v.union(revokeResultValidator, strictReverificationHintValidator),
  handler: async (
    ctx,
    args,
  ): Promise<Infer<typeof revokeResultValidator> | StrictReverificationHint> =>
    await runSystemAdminReverifiedOperation(ctx, args, async (writeArgs) =>
      ctx.runMutation(internal.systemAdmins.revokeSystemAdmin, writeArgs),
    ),
});

export const systemAdminMembershipOperation = action({
  args: {
    targetUserId: v.id("users"),
    operation: systemAdminMembershipOperationValidator,
    sourceGroupId: v.optional(v.id("groups")),
    targetGroupId: v.optional(v.id("groups")),
    reason: v.string(),
    sessionToken: v.string(),
  },
  returns: v.union(membershipResultValidator, strictReverificationHintValidator),
  handler: async (
    ctx,
    args,
  ): Promise<Infer<typeof membershipResultValidator> | StrictReverificationHint> =>
    await runSystemAdminReverifiedOperation(ctx, args, async (writeArgs) =>
      ctx.runMutation(internal.systemAdminMembership.systemAdminMembershipOperation, writeArgs),
    ),
});

export const systemAdminRoleOperation = action({
  args: {
    operation: systemAdminRoleOperationValidator,
    groupId: v.id("groups"),
    targetUserId: v.id("users"),
    sourceOwnerUserId: v.optional(v.id("users")),
    newRole: v.optional(groupRoleValidator),
    reason: v.string(),
    sessionToken: v.string(),
  },
  returns: v.union(v.null(), strictReverificationHintValidator),
  handler: async (ctx, args): Promise<null | StrictReverificationHint> =>
    await runSystemAdminReverifiedOperation(ctx, args, async (writeArgs) =>
      ctx.runMutation(internal.systemAdminRoleOperations.systemAdminRoleOperation, writeArgs),
    ),
});

export const recoverOwnerlessGroup = action({
  args: {
    groupId: v.id("groups"),
    targetUserId: v.id("users"),
    reason: v.string(),
    sessionToken: v.string(),
  },
  returns: v.union(v.null(), strictReverificationHintValidator),
  handler: async (ctx, args): Promise<null | StrictReverificationHint> =>
    await runSystemAdminReverifiedOperation(ctx, args, async (writeArgs) =>
      ctx.runMutation(internal.systemAdminOwnerlessGroupRecovery.recoverOwnerlessGroup, writeArgs),
    ),
});

export const resumeGroupDeletion = action({
  args: {
    jobId: v.id("groupDeletionJobs"),
    reason: v.string(),
    sessionToken: v.string(),
  },
  returns: v.union(v.null(), strictReverificationHintValidator),
  handler: async (ctx, args): Promise<null | StrictReverificationHint> =>
    await runSystemAdminReverifiedOperation(ctx, args, async (writeArgs) =>
      ctx.runMutation(internal.systemAdminGroupDeletion.resumeGroupDeletion, writeArgs),
    ),
});

export const updateNotificationSetting = action({
  args: {
    type: transactionalEmailTypeValidator,
    channel: notificationChannelValidator,
    enabled: v.boolean(),
    reason: v.string(),
    confirmMandatoryEmailDisable: v.optional(v.boolean()),
    sessionToken: v.string(),
  },
  returns: v.union(notificationSettingResultValidator, strictReverificationHintValidator),
  handler: async (
    ctx,
    args,
  ): Promise<Infer<typeof notificationSettingResultValidator> | StrictReverificationHint> =>
    await runSystemAdminReverifiedOperation(ctx, args, async (writeArgs) =>
      ctx.runMutation(internal.notificationSettings.updateNotificationSetting, writeArgs),
    ),
});
