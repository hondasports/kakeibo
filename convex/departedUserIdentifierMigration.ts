/**
 * 既に退会したユーザーの識別子を、残るグループのデータから取り除く一回限りの内部 migration（#2048）。
 *
 * 退会の完了処理（lib/usecase/accountDeletion/finalizeAccountDeletion.ts）が識別子を取り除くように
 * なる前に退会した人の分を、同じ結果にそろえる。
 *   - 作成者を持つ家計データ（ACCOUNT_DELETION_CREATOR_TABLES）: createdByUserId を未設定に戻す
 *   - 退会した人が受諾した招待: 削除する（本人のメールアドレスを含むため）
 *   - 退会した人が送った招待: invitedByUserId を匿名の値にする
 * 監査ログ（managementAuditLogs）は、操作の証跡なので触らない。
 *
 * 対象にできないもの: 退会した人宛てで、受諾されなかった招待。本人の users 行が無く、
 * 招待のメールアドレスが退会した人のものかを確かめられない。
 *
 * 【取り除いた識別子は元に戻せない】
 * 退会が完了した記録は日次の掃除で消えるため、「退会した」ことを直接は確かめられない。users に行が無く、
 * グループの所属も、完了していない退会リクエストも無い userId だけを退会済みとみなす。判断できない行は
 * skippedUncertain に数えて変更しない。プロフィール作成に失敗したまま全グループを抜けた人は
 * 退会済みと区別できないが、影響は作成者の記録が消えることだけで、家計データは変わらない。
 *
 * 実行手順（最初は非本番の deployment で行う。本番での実行は、件数を示して承認を得てから）:
 *   1. 件数を調べる（データは変えない。continueCursor が null になるまで、返った値を cursor に渡す）
 *      pnpm exec convex run departedUserIdentifierMigration:count '{}'
 *   2. 実行する（続きは自分で予約する。途中で止まっても、最初から実行し直してよい）
 *      pnpm exec convex run departedUserIdentifierMigration:executeBatch '{}'
 *   3. もう一度 1 を行い、skippedUncertain 以外が全て 0 であることを確かめる
 *
 * ログ・戻り値は件数だけで、識別子やメールアドレスを含めない。
 */
import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import {
  ACCOUNT_DELETION_CREATOR_TABLES,
  DELETED_USER_PLACEHOLDER_ID,
  type AccountDeletionCreatorTable,
} from "../lib/domain/accountDeletion/residualIdentifierStore";

const PAGE_SIZE = 50;
const DELETION_REQUEST_SCAN_LIMIT = 50;

const PHASES = [...ACCOUNT_DELETION_CREATOR_TABLES, "groupInvitations"] as const;
type Phase = (typeof PHASES)[number];
type ReadCtx = Pick<QueryCtx, "db">;

/** cursor は "<phase>:<Convex cursor>"。省略は最初の phase の先頭。 */
function parseCursor(cursor: string | undefined): { phase: Phase; inner: string | null } {
  if (cursor === undefined) return { phase: PHASES[0], inner: null };
  const separator = cursor.indexOf(":");
  const phase = PHASES.find((value) => value === cursor.slice(0, separator));
  if (separator < 0 || phase === undefined) throw new Error("invalid cursor");
  return { phase, inner: cursor.slice(separator + 1) || null };
}

/** 次に渡す cursor。phase が尽きたら次の phase の先頭、全 phase が終われば null。 */
function nextCursor(phase: Phase, page: { isDone: boolean; continueCursor: string }) {
  if (!page.isDone) return `${phase}:${page.continueCursor}`;
  const next = PHASES[PHASES.indexOf(phase) + 1];
  return next === undefined ? null : `${next}:`;
}

type UserState = "present" | "departed" | "uncertain";

async function classifyUser(ctx: ReadCtx, userId: string): Promise<UserState> {
  const user = await ctx.db
    .query("users")
    .withIndex("by_token_identifier", (q) => q.eq("userId", userId))
    .first();
  if (user !== null) return "present";
  const membership = await ctx.db
    .query("groupMembers")
    .withIndex("by_user_id", (q) => q.eq("userId", userId))
    .first();
  if (membership !== null) return "uncertain";
  const requests = await ctx.db
    .query("accountDeletionRequests")
    .withIndex("by_user_id", (q) => q.eq("userId", userId))
    .take(DELETION_REQUEST_SCAN_LIMIT);
  const undecidable =
    requests.length === DELETION_REQUEST_SCAN_LIMIT ||
    requests.some((request) => request.status !== "completed");
  return undecidable ? "uncertain" : "departed";
}

/** 同じページで同じ人を何度も調べないようにする。 */
function createUserClassifier(ctx: ReadCtx) {
  const states = new Map<string, UserState>();
  return async (userId: string | undefined): Promise<UserState> => {
    if (userId === undefined || userId === DELETED_USER_PLACEHOLDER_ID) return "present";
    const known = states.get(userId);
    if (known !== undefined) return known;
    const state = await classifyUser(ctx, userId);
    states.set(userId, state);
    return state;
  };
}

type Plan = {
  creators: Doc<AccountDeletionCreatorTable>["_id"][];
  acceptedInvitations: Doc<"groupInvitations">["_id"][];
  sentInvitations: Doc<"groupInvitations">["_id"][];
  skippedUncertain: number;
  continueCursor: string | null;
};

/** 1ページ分の、取り除く対象を求める。count と executeBatch が同じ判定を使う。 */
async function planPage(ctx: ReadCtx, cursor: string | undefined): Promise<Plan> {
  const { phase, inner } = parseCursor(cursor);
  const classify = createUserClassifier(ctx);
  const plan: Plan = {
    creators: [],
    acceptedInvitations: [],
    sentInvitations: [],
    skippedUncertain: 0,
    continueCursor: null,
  };
  const options = { cursor: inner, numItems: PAGE_SIZE };

  if (phase !== "groupInvitations") {
    const page = await ctx.db.query(phase).paginate(options);
    for (const doc of page.page) {
      const state = await classify(doc.createdByUserId);
      if (state === "departed") plan.creators.push(doc._id);
      if (state === "uncertain") plan.skippedUncertain += 1;
    }
    return { ...plan, continueCursor: nextCursor(phase, page) };
  }

  const page = await ctx.db.query("groupInvitations").paginate(options);
  for (const invitation of page.page) {
    const accepted = await classify(invitation.acceptedByUserId);
    if (accepted === "departed") {
      plan.acceptedInvitations.push(invitation._id);
      continue;
    }
    const sender = await classify(invitation.invitedByUserId);
    if (sender === "departed") plan.sentInvitations.push(invitation._id);
    if (accepted === "uncertain" || sender === "uncertain") plan.skippedUncertain += 1;
  }
  return { ...plan, continueCursor: nextCursor(phase, page) };
}

const resultValidator = v.object({
  creators: v.number(),
  acceptedInvitations: v.number(),
  sentInvitations: v.number(),
  skippedUncertain: v.number(),
  continueCursor: v.union(v.string(), v.null()),
});

function toResult(plan: Plan) {
  return {
    creators: plan.creators.length,
    acceptedInvitations: plan.acceptedInvitations.length,
    sentInvitations: plan.sentInvitations.length,
    skippedUncertain: plan.skippedUncertain,
    continueCursor: plan.continueCursor,
  };
}

export const count = internalQuery({
  args: { cursor: v.optional(v.string()) },
  returns: resultValidator,
  handler: async (ctx, args) => toResult(await planPage(ctx, args.cursor)),
});

async function applyPlan(ctx: MutationCtx, plan: Plan) {
  for (const id of plan.creators) await ctx.db.patch(id, { createdByUserId: undefined });
  for (const id of plan.acceptedInvitations) await ctx.db.delete(id);
  for (const id of plan.sentInvitations) {
    await ctx.db.patch(id, { invitedByUserId: DELETED_USER_PLACEHOLDER_ID });
  }
}

export const executeBatch = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: resultValidator,
  handler: async (ctx, args) => {
    const plan = await planPage(ctx, args.cursor);
    await applyPlan(ctx, plan);
    const result = toResult(plan);
    console.log(
      `departedUserIdentifierMigration: creators=${result.creators} acceptedInvitations=${result.acceptedInvitations} sentInvitations=${result.sentInvitations} skippedUncertain=${result.skippedUncertain} done=${result.continueCursor === null}`,
    );
    if (result.continueCursor !== null) {
      await ctx.scheduler.runAfter(0, internal.departedUserIdentifierMigration.executeBatch, {
        cursor: result.continueCursor,
      });
    }
    return result;
  },
});
