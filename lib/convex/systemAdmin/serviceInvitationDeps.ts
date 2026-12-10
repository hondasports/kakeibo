/**
 * システム招待ユースケースの依存組み立て（composition root）。
 */
import type { MutationCtx, QueryCtx } from "../../../convex/_generated/server";
import { createEnqueueJobDeps } from "../email/emailDeps";
import { createEmailSuppressionReader } from "../email/convexEmailSuppressionStore";
import { createUserDirectoryRead } from "../groups/convexUserDirectory";
import { createGroupInvitationReadRepository } from "../groups/convexGroupInvitationRepository";
import { createSystemAdminReadStore } from "./convexSystemAdminStore";
import { createSystemAdminAuditLogStore } from "./convexSystemAdminAuditLogStore";
import { createNotificationSettingReader } from "../notifications/convexNotificationSettingStore";
import {
  createGroupNameReader,
  createInvitationEmailStatusReader,
  createInvitationOpenEmailJobCanceller,
  createServiceInvitationOperationStore,
} from "./convexServiceInvitationStores";

/** 認可・検証だけを行う query 向け。 */
export function createServiceInvitationReadDeps(ctx: Pick<QueryCtx, "db">) {
  return {
    admins: createSystemAdminReadStore(ctx),
    users: createUserDirectoryRead(ctx),
    suppressions: createEmailSuppressionReader(ctx),
    notificationSettings: createNotificationSettingReader(ctx),
    invitations: createGroupInvitationReadRepository(ctx),
    groupNames: createGroupNameReader(ctx),
    emailStatuses: createInvitationEmailStatusReader(ctx),
  };
}

/** 一覧のenrichと監査を1つのmutationで行う向け。 */
export function createServiceInvitationEnrichDeps(ctx: Pick<MutationCtx, "db">) {
  return {
    ...createServiceInvitationReadDeps(ctx),
    auditLogs: createSystemAdminAuditLogStore(ctx),
  };
}

/** 送信ジョブと監査ログを書く mutation 向け。 */
export function createServiceInvitationCommitDeps(ctx: Pick<MutationCtx, "db" | "scheduler">) {
  return {
    admins: createSystemAdminReadStore(ctx),
    users: createUserDirectoryRead(ctx),
    auditLogs: createSystemAdminAuditLogStore(ctx),
    email: createEnqueueJobDeps(ctx),
    openEmailJobs: createInvitationOpenEmailJobCanceller(ctx),
    revocationOperations: createServiceInvitationOperationStore(ctx),
  };
}
