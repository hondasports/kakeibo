import { normalizeEmail } from "../../lib/domain/users/email";
import { httpAction } from "../_generated/server";
import type { ActionCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import {
  getConfiguredE2eUserId,
  readE2eJsonObject,
  requireE2eSecret,
  requireE2eUserId,
} from "./e2eAuth";
import { GROUP_ROLES, type GroupRole } from "../../lib/domain/groups/role";

type E2eCleanupBody = {
  userId?: string;
  seededUserId?: string;
  email?: string;
  groupId?: string;
  resetWeekSession?: boolean;
  weekStartDate?: string;
  deleteE2eCategories?: boolean;
  clearMonthlyIncome?: boolean;
  clearAiExpenseQueue?: boolean;
  clearE2eExpenseEntries?: boolean;
  clearGroupMemberships?: boolean;
  clearGroupInvitations?: boolean;
  clearLineLink?: boolean;
  clearNotificationData?: boolean;
  clearSavedExpenseSearches?: boolean;
  setGroupMemberRole?: GroupRole;
  seedGroupMember?: { displayName: string; email: string };
};

const STRING_FIELDS = ["userId", "seededUserId", "email", "groupId", "weekStartDate"] as const;
const MAX_E2E_FIELD_LENGTH = 512;
const MAX_E2E_EMAIL_LENGTH = 320;
const BOOLEAN_FIELDS = [
  "resetWeekSession",
  "deleteE2eCategories",
  "clearMonthlyIncome",
  "clearAiExpenseQueue",
  "clearE2eExpenseEntries",
  "clearGroupMemberships",
  "clearGroupInvitations",
  "clearLineLink",
  "clearNotificationData",
  "clearSavedExpenseSearches",
] as const;

function badRequest(message: string) {
  return new Response(JSON.stringify({ error: message }), {
    status: 400,
    headers: { "Cache-Control": "no-store", "Content-Type": "application/json" },
  });
}

function validateCleanupBody(body: E2eCleanupBody) {
  for (const field of STRING_FIELDS) {
    if (
      body[field] !== undefined &&
      (typeof body[field] !== "string" || body[field].length > MAX_E2E_FIELD_LENGTH)
    ) {
      return `Invalid ${field}.`;
    }
  }
  for (const field of BOOLEAN_FIELDS) {
    if (body[field] !== undefined && typeof body[field] !== "boolean") {
      return `Invalid ${field}.`;
    }
  }
  if (body.setGroupMemberRole !== undefined && !GROUP_ROLES.includes(body.setGroupMemberRole)) {
    return "Invalid setGroupMemberRole.";
  }
  if (body.seedGroupMember !== undefined) {
    if (
      body.seedGroupMember === null ||
      typeof body.seedGroupMember !== "object" ||
      typeof body.seedGroupMember.displayName !== "string" ||
      typeof body.seedGroupMember.email !== "string" ||
      body.seedGroupMember.displayName.length > MAX_E2E_FIELD_LENGTH ||
      body.seedGroupMember.email.length > MAX_E2E_EMAIL_LENGTH
    ) {
      return "Invalid seedGroupMember.";
    }
  }
  return null;
}

function isSeededMembershipCleanupOnly(body: E2eCleanupBody) {
  return (
    body.userId !== undefined &&
    body.email === undefined &&
    body.seededUserId !== undefined &&
    body.seededUserId.startsWith("e2e-seed|") &&
    body.groupId === undefined &&
    body.clearGroupMemberships === true &&
    body.resetWeekSession !== true &&
    body.deleteE2eCategories !== true &&
    body.clearMonthlyIncome !== true &&
    body.clearAiExpenseQueue !== true &&
    body.clearE2eExpenseEntries !== true &&
    body.clearGroupInvitations !== true &&
    body.clearLineLink !== true &&
    body.clearNotificationData !== true &&
    body.clearSavedExpenseSearches !== true &&
    body.setGroupMemberRole === undefined &&
    body.seedGroupMember === undefined
  );
}

async function resolveE2eGroupId(
  ctx: ActionCtx,
  body: E2eCleanupBody,
  userId: string,
): Promise<Id<"groups"> | null> {
  const configuredGroupId = await ctx.runQuery(internal.groups.e2e.getGroupIdByUserId, { userId });
  if (!body.groupId) {
    return configuredGroupId;
  }

  const requestedGroupId = await ctx.runQuery(internal.groups.e2e.normalizeGroupId, {
    groupId: body.groupId,
  });
  if (requestedGroupId === null || requestedGroupId !== configuredGroupId) {
    return null;
  }
  return configuredGroupId;
}

// ---------------------------------------------------------------------------
// POST /e2e/cleanup
// ---------------------------------------------------------------------------
//
// E2E テスト専用のデータクリーンアップエンドポイント。
// テストグループのレシート削除と、必要に応じた週次セッション状態リセットを行い、
// Dev DB のゴミや状態依存を防ぐ。
//
// セキュリティ:
//   - X-E2E-Cleanup-Secret ヘッダーで認証する。
//     値は環境変数 E2E_CLEANUP_SECRET と照合する。
//   - APP_ENV が development 以外、または固定テストユーザーが未設定の場合は拒否する。
//
// リクエストボディ:
//   {
//     "userId": "<Clerk の tokenIdentifier>",   // 固定E2Eユーザー（認証主体）
//     "seededUserId": "<e2e-seed|...>",        // 所属削除だけを許可するE2E seedユーザー
//     "email": "<Clerk の email>",              // userId の代替解決用
//     "groupId": "<groups テーブルの ID>",        // グループデータのクリーンアップ用
//     "clearGroupMemberships": true,
//     "resetWeekSession": true,
//     "weekStartDate": "YYYY-MM-DD",
//     "deleteE2eCategories": true,
//     "clearAiExpenseQueue": true,
//     "clearLineLink": true
//   }
//
// レスポンス:
//   200: 実行した cleanup ごとの件数
//   400: 入力不正
//   401/403: 認証・認可失敗
//   503: E2E設定未完了または本番環境（誤操作防止）

type CleanupResults = {
  receipts: { deletedCount: number } | null;
  aiExpenseQueue: {
    deletedDraftCount: number;
    deletedItemCount: number;
    deletedBatchCount: number;
    deletedJobCount: number;
  } | null;
  weekSession: { reset: boolean } | null;
  categories: { deletedCount: number } | null;
  monthlyIncome: { cleared: boolean } | null;
  lineLink: { deletedCount: number } | null;
  notificationData: { deletedCount: number } | null;
  savedExpenseSearches: { deletedCount: number } | null;
  expenseEntries: { deletedCount: number } | null;
  groupMemberships: { deletedCount: number } | null;
  groupMemberRole: { updated: boolean } | null;
  groupInvitations: { deletedCount: number } | null;
  seededGroupMember: { memberUserId: string } | null;
};

type CleanupStepInput = {
  ctx: ActionCtx;
  body: E2eCleanupBody;
  resolvedUserId: string;
  resolvedGroupId: Id<"groups"> | null;
  isSeededCleanup: boolean;
  results: CleanupResults;
};

type CleanupStep = () => Promise<void>;

class CleanupHttpError extends Error {
  readonly response: Response;

  constructor(response: Response) {
    super("cleanup request failed");
    this.response = response;
  }
}

function jsonErrorResponse(message: string, status: number) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "Cache-Control": "no-store", "Content-Type": "application/json" },
  });
}

function forbiddenResponse() {
  return jsonErrorResponse("Forbidden.", 403);
}

function emptyCleanupResults(): CleanupResults {
  return {
    receipts: null,
    aiExpenseQueue: null,
    weekSession: null,
    categories: null,
    monthlyIncome: null,
    lineLink: null,
    notificationData: null,
    savedExpenseSearches: null,
    expenseEntries: null,
    groupMemberships: null,
    groupMemberRole: null,
    groupInvitations: null,
    seededGroupMember: null,
  };
}

async function resolveCleanupActorUserId(ctx: ActionCtx, body: E2eCleanupBody) {
  const userIdByEmail = body.email
    ? await ctx.runQuery(internal.users.internal.getUserIdByEmail, { email: body.email })
    : null;
  return userIdByEmail ?? body.userId ?? null;
}

async function resolveSeededCleanupGroupId(
  ctx: ActionCtx,
  resolvedUserId: string,
): Promise<Id<"groups"> | null> {
  const configuredUserId = getConfiguredE2eUserId();
  const actorGroupId = configuredUserId
    ? await ctx.runQuery(internal.groups.e2e.getGroupIdByUserId, {
        userId: configuredUserId,
      })
    : null;
  const seededGroupId = await ctx.runQuery(internal.groups.e2e.getGroupIdByUserId, {
    userId: resolvedUserId,
  });
  if (!actorGroupId || (seededGroupId !== null && actorGroupId !== seededGroupId)) {
    return null;
  }
  return actorGroupId;
}

async function clearAiExpenseQueueData(
  ctx: ActionCtx,
  groupId: Id<"groups">,
  userId: string,
): Promise<NonNullable<CleanupResults["aiExpenseQueue"]>> {
  let deletedDraftCount = 0;
  let deletedItemCount = 0;
  let deletedBatchCount = 0;
  let deletedJobCount = 0;

  while (true) {
    const draftResult = await ctx.runMutation(
      internal.aiExpenseDrafts.internal.deleteDraftsByUserBatch,
      { groupId, userId },
    );
    deletedDraftCount += draftResult.deletedDraftCount;
    deletedItemCount += draftResult.deletedItemCount;
    if (!draftResult.hasMore) {
      break;
    }
  }

  while (true) {
    const jobResult = await ctx.runMutation(
      internal.receiptAnalysisJobs.internal.deleteReceiptAnalysisDataByUserBatch,
      { groupId, userId },
    );
    deletedBatchCount += jobResult.deletedBatchCount;
    deletedJobCount += jobResult.deletedJobCount;
    if (!jobResult.hasMore) {
      break;
    }
  }

  return { deletedDraftCount, deletedItemCount, deletedBatchCount, deletedJobCount };
}

async function runBatchedUserCleanup(
  runBatch: () => Promise<{ deletedCount: number; hasMore: boolean }>,
): Promise<{ deletedCount: number }> {
  let deletedCount = 0;
  while (true) {
    const result = await runBatch();
    deletedCount += result.deletedCount;
    if (!result.hasMore) {
      return { deletedCount };
    }
  }
}

function buildInitialGroupCleanupSteps(input: CleanupStepInput): CleanupStep[] {
  const { ctx, body, resolvedUserId, resolvedGroupId, isSeededCleanup, results } = input;
  const steps: CleanupStep[] = [];
  if (resolvedGroupId && !isSeededCleanup) {
    steps.push(async () => {
      results.receipts = await ctx.runMutation(internal.receipts.crud.deleteReceiptsByUser, {
        groupId: resolvedGroupId,
        userId: resolvedUserId,
      });
    });
  }
  if (resolvedGroupId && body.clearAiExpenseQueue) {
    steps.push(async () => {
      results.aiExpenseQueue = await clearAiExpenseQueueData(ctx, resolvedGroupId, resolvedUserId);
    });
  }
  if (resolvedGroupId && body.resetWeekSession) {
    steps.push(async () => {
      if (!body.weekStartDate) {
        throw new CleanupHttpError(
          jsonErrorResponse("weekStartDate is required when resetWeekSession is true.", 400),
        );
      }
      results.weekSession = await ctx.runMutation(
        internal.weekSessions.internal.resetWeekSessionForUser,
        { groupId: resolvedGroupId, weekStartDate: body.weekStartDate },
      );
    });
  }
  if (resolvedGroupId && body.deleteE2eCategories) {
    steps.push(async () => {
      results.categories = await ctx.runMutation(
        internal.categories.internal.deleteE2eCategoriesByUser,
        { groupId: resolvedGroupId },
      );
    });
  }
  return steps;
}

function buildUserDataCleanupSteps(input: CleanupStepInput): CleanupStep[] {
  const { ctx, body, resolvedUserId, results } = input;
  const steps: CleanupStep[] = [];
  if (body.clearMonthlyIncome) {
    steps.push(async () => {
      results.monthlyIncome = await ctx.runMutation(
        internal.users.internal.clearUserMonthlyIncome,
        { userId: resolvedUserId },
      );
    });
  }
  if (body.clearLineLink) {
    steps.push(async () => {
      results.lineLink = await runBatchedUserCleanup(() =>
        ctx.runMutation(internal.lineLink.internal.clearE2eDataForUser, {
          userId: resolvedUserId,
        }),
      );
    });
  }
  if (body.clearNotificationData) {
    steps.push(async () => {
      results.notificationData = await runBatchedUserCleanup(() =>
        ctx.runMutation(internal.notifications.internal.clearE2eNotificationDataForUser, {
          userId: resolvedUserId,
        }),
      );
    });
  }
  if (body.clearSavedExpenseSearches) {
    steps.push(async () => {
      results.savedExpenseSearches = await runBatchedUserCleanup(() =>
        ctx.runMutation(internal.savedExpenseSearches.internal.clearE2eDataForUser, {
          userId: resolvedUserId,
        }),
      );
    });
  }
  return steps;
}

function buildFinalGroupCleanupSteps(input: CleanupStepInput): CleanupStep[] {
  const { ctx, body, resolvedUserId, resolvedGroupId, results } = input;
  const steps: CleanupStep[] = [];
  if (resolvedGroupId && body.clearE2eExpenseEntries) {
    steps.push(async () => {
      results.expenseEntries = await ctx.runMutation(
        internal.expenseEntries.internal.deleteE2eExpenseEntriesByUser,
        { groupId: resolvedGroupId, userId: resolvedUserId },
      );
    });
  }
  if (body.clearGroupMemberships) {
    steps.push(async () => {
      results.groupMemberships = await ctx.runMutation(
        internal.groups.e2e.deleteGroupMembershipsByUser,
        { userId: resolvedUserId, groupId: resolvedGroupId },
      );
    });
  }
  if (body.setGroupMemberRole) {
    steps.push(async () => {
      results.groupMemberRole = await ctx.runMutation(
        internal.groups.e2e.setGroupMemberRoleForE2e,
        { userId: resolvedUserId, groupId: resolvedGroupId, role: body.setGroupMemberRole! },
      );
    });
  }
  if (resolvedGroupId && body.clearGroupInvitations) {
    steps.push(async () => {
      results.groupInvitations = await ctx.runMutation(
        internal.groups.e2e.clearGroupInvitationsForE2e,
        { groupId: resolvedGroupId },
      );
    });
  }
  return steps;
}

function buildCleanupSteps(input: CleanupStepInput): CleanupStep[] {
  return [
    ...buildInitialGroupCleanupSteps(input),
    ...buildUserDataCleanupSteps(input),
    ...buildFinalGroupCleanupSteps(input),
  ];
}

async function seedGroupMemberForCleanup(
  ctx: ActionCtx,
  body: E2eCleanupBody,
  resolvedGroupId: Id<"groups"> | null,
): Promise<CleanupResults["seededGroupMember"]> {
  if (!body.seedGroupMember) {
    return null;
  }
  if (!resolvedGroupId) {
    throw new CleanupHttpError(badRequest("groupId is required."));
  }

  const displayName = body.seedGroupMember.displayName?.trim();
  const memberEmail = normalizeEmail(body.seedGroupMember.email);
  if (!displayName || !memberEmail) {
    throw new CleanupHttpError(
      jsonErrorResponse("seedGroupMember.displayName and email are required.", 400),
    );
  }

  return ctx.runMutation(internal.groups.e2e.seedGroupMemberForE2e, {
    groupId: resolvedGroupId,
    displayName,
    email: memberEmail,
  });
}

async function executeCleanupSteps(input: CleanupStepInput): Promise<void> {
  for (const step of buildCleanupSteps(input)) {
    await step();
  }
  input.results.seededGroupMember = await seedGroupMemberForCleanup(
    input.ctx,
    input.body,
    input.resolvedGroupId,
  );
}

type AuthorizedCleanup = {
  body: E2eCleanupBody;
  actorUserId: string;
  isSeededCleanup: boolean;
};

type CleanupTarget = {
  resolvedUserId: string;
  resolvedGroupId: Id<"groups"> | null;
  isSeededCleanup: boolean;
};

async function readAuthorizedCleanup(
  ctx: ActionCtx,
  req: Request,
): Promise<AuthorizedCleanup | Response> {
  const authError = requireE2eSecret(req, "E2E cleanup is not enabled in this environment.");
  if (authError) {
    return authError;
  }

  const bodyResult = await readE2eJsonObject<E2eCleanupBody>(req);
  if (bodyResult instanceof Response) {
    return bodyResult;
  }
  const body = bodyResult;
  const validationError = validateCleanupBody(body);
  if (validationError) return badRequest(validationError);

  const actorUserId = await resolveCleanupActorUserId(ctx, body);
  if (!actorUserId) {
    return badRequest("userId or email is required.");
  }
  const userAuthorizationError = requireE2eUserId(actorUserId);
  if (userAuthorizationError) {
    return userAuthorizationError;
  }

  const isSeededCleanup = body.seededUserId !== undefined;
  if (isSeededCleanup && !isSeededMembershipCleanupOnly(body)) {
    return forbiddenResponse();
  }
  return { body, actorUserId, isSeededCleanup };
}

async function resolveCleanupTarget(
  ctx: ActionCtx,
  cleanup: AuthorizedCleanup,
): Promise<CleanupTarget | Response> {
  const { body, actorUserId, isSeededCleanup } = cleanup;
  const resolvedUserId = body.seededUserId ?? actorUserId;
  const seededCleanupGroupId = isSeededCleanup
    ? await resolveSeededCleanupGroupId(ctx, resolvedUserId)
    : null;
  if (isSeededCleanup && seededCleanupGroupId === null) {
    return forbiddenResponse();
  }

  const resolvedGroupId = isSeededCleanup
    ? seededCleanupGroupId
    : await resolveE2eGroupId(ctx, body, actorUserId);
  if (body.groupId && resolvedGroupId === null) {
    return forbiddenResponse();
  }
  if (body.resetWeekSession && !resolvedGroupId) {
    return badRequest("groupId is required.");
  }
  return { resolvedUserId, resolvedGroupId, isSeededCleanup };
}

export const e2eCleanupHandler = httpAction(async (ctx, req) => {
  try {
    const cleanup = await readAuthorizedCleanup(ctx, req);
    if (cleanup instanceof Response) {
      return cleanup;
    }
    const target = await resolveCleanupTarget(ctx, cleanup);
    if (target instanceof Response) {
      return target;
    }

    const results = emptyCleanupResults();
    await executeCleanupSteps({
      ctx,
      body: cleanup.body,
      resolvedUserId: target.resolvedUserId,
      resolvedGroupId: target.resolvedGroupId,
      isSeededCleanup: target.isSeededCleanup,
      results,
    });

    return new Response(JSON.stringify(results), {
      status: 200,
      headers: { "Cache-Control": "no-store", "Content-Type": "application/json" },
    });
  } catch (error) {
    if (error instanceof CleanupHttpError) {
      return error.response;
    }
    throw error;
  }
});
