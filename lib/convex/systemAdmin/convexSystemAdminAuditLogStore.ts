/**
 * SystemAdminAuditLogStore の Convex 実装。
 * フィルタ組み合わせ→インデックス選択の分岐順序はベース実装を維持する。
 */
import type { MutationCtx, QueryCtx } from "../../../convex/_generated/server";
import type { Doc, Id } from "../../../convex/_generated/dataModel";
import type {
  SystemAdminAuditLogReader,
  SystemAdminAuditLogRecord,
  SystemAdminAuditLogStore,
} from "../../domain/systemAdmin/auditLog";
import { maskAuditLogEmails } from "../../domain/systemAdmin/auditLogMasking";

function auditDocToRecord(doc: Doc<"systemAdminAuditLogs">): SystemAdminAuditLogRecord {
  const { _id, ...fields } = doc;
  return { ...fields, id: _id } as SystemAdminAuditLogRecord;
}

type AuditLogFilter = Parameters<SystemAdminAuditLogReader["paginate"]>[0];
type AuditLogPaginationOptions = Parameters<SystemAdminAuditLogReader["paginate"]>[1];

type AuditLogPageContext = Pick<QueryCtx, "db">;

/** action+actor+targetの複合indexで監査ログをページングする。 */
function paginateByActionActorTarget(
  ctx: AuditLogPageContext,
  filter: AuditLogFilter,
  opts: AuditLogPaginationOptions,
) {
  const { from, to, action, actorUserId, targetUserId } = filter;
  return ctx.db
    .query("systemAdminAuditLogs")
    .withIndex("by_action_and_actor_user_id_and_target_user_id_and_created_at", (q) =>
      q
        .eq("action", action!)
        .eq("actorUserId", actorUserId as Id<"users">)
        .eq("targetUserId", targetUserId as Id<"users">)
        .gte("createdAt", from)
        .lte("createdAt", to),
    )
    .order("desc")
    .paginate(opts);
}

/** action+actorの複合indexで監査ログをページングする。 */
function paginateByActionActor(
  ctx: AuditLogPageContext,
  filter: AuditLogFilter,
  opts: AuditLogPaginationOptions,
) {
  const { from, to, action, actorUserId } = filter;
  return ctx.db
    .query("systemAdminAuditLogs")
    .withIndex("by_action_and_actor_user_id_and_created_at", (q) =>
      q
        .eq("action", action!)
        .eq("actorUserId", actorUserId as Id<"users">)
        .gte("createdAt", from)
        .lte("createdAt", to),
    )
    .order("desc")
    .paginate(opts);
}

/** action+targetの複合indexで監査ログをページングする。 */
function paginateByActionTarget(
  ctx: AuditLogPageContext,
  filter: AuditLogFilter,
  opts: AuditLogPaginationOptions,
) {
  const { from, to, action, targetUserId } = filter;
  return ctx.db
    .query("systemAdminAuditLogs")
    .withIndex("by_action_and_target_user_id_and_created_at", (q) =>
      q
        .eq("action", action!)
        .eq("targetUserId", targetUserId as Id<"users">)
        .gte("createdAt", from)
        .lte("createdAt", to),
    )
    .order("desc")
    .paginate(opts);
}

/** actor+targetの複合indexで監査ログをページングする。 */
function paginateByActorTarget(
  ctx: AuditLogPageContext,
  filter: AuditLogFilter,
  opts: AuditLogPaginationOptions,
) {
  const { from, to, actorUserId, targetUserId } = filter;
  return ctx.db
    .query("systemAdminAuditLogs")
    .withIndex("by_actor_user_id_and_target_user_id_and_created_at", (q) =>
      q
        .eq("actorUserId", actorUserId as Id<"users">)
        .eq("targetUserId", targetUserId as Id<"users">)
        .gte("createdAt", from)
        .lte("createdAt", to),
    )
    .order("desc")
    .paginate(opts);
}

/** action indexで監査ログをページングする。 */
function paginateByAction(
  ctx: AuditLogPageContext,
  filter: AuditLogFilter,
  opts: AuditLogPaginationOptions,
) {
  const { from, to, action } = filter;
  return ctx.db
    .query("systemAdminAuditLogs")
    .withIndex("by_action_and_created_at", (q) =>
      q.eq("action", action!).gte("createdAt", from).lte("createdAt", to),
    )
    .order("desc")
    .paginate(opts);
}

/** actor indexで監査ログをページングする。 */
function paginateByActor(
  ctx: AuditLogPageContext,
  filter: AuditLogFilter,
  opts: AuditLogPaginationOptions,
) {
  const { from, to, actorUserId } = filter;
  return ctx.db
    .query("systemAdminAuditLogs")
    .withIndex("by_actor_user_id_and_created_at", (q) =>
      q
        .eq("actorUserId", actorUserId as Id<"users">)
        .gte("createdAt", from)
        .lte("createdAt", to),
    )
    .order("desc")
    .paginate(opts);
}

/** target user indexで監査ログをページングする。 */
function paginateByTargetUser(
  ctx: AuditLogPageContext,
  filter: AuditLogFilter,
  opts: AuditLogPaginationOptions,
) {
  const { from, to, targetUserId } = filter;
  return ctx.db
    .query("systemAdminAuditLogs")
    .withIndex("by_target_user_id_and_created_at", (q) =>
      q
        .eq("targetUserId", targetUserId as Id<"users">)
        .gte("createdAt", from)
        .lte("createdAt", to),
    )
    .order("desc")
    .paginate(opts);
}

/** createdAt indexだけで監査ログをページングする。 */
function paginateByCreatedAt(
  ctx: AuditLogPageContext,
  filter: AuditLogFilter,
  opts: AuditLogPaginationOptions,
) {
  const { from, to } = filter;
  return ctx.db
    .query("systemAdminAuditLogs")
    .withIndex("by_created_at", (q) => q.gte("createdAt", from).lte("createdAt", to))
    .order("desc")
    .paginate(opts);
}

/** action/actor/targetUserの組合せに対応する監査ログindexでページングする。 */
async function paginateUngroupedAuditLogs(
  ctx: AuditLogPageContext,
  filter: AuditLogFilter,
  opts: AuditLogPaginationOptions,
) {
  const { action, actorUserId, targetUserId } = filter;
  if (action && actorUserId && targetUserId) {
    return await paginateByActionActorTarget(ctx, filter, opts);
  }
  if (action && actorUserId) {
    return await paginateByActionActor(ctx, filter, opts);
  }
  if (action && targetUserId) {
    return await paginateByActionTarget(ctx, filter, opts);
  }
  if (actorUserId && targetUserId) {
    return await paginateByActorTarget(ctx, filter, opts);
  }
  if (action) {
    return await paginateByAction(ctx, filter, opts);
  }
  if (actorUserId) {
    return await paginateByActor(ctx, filter, opts);
  }
  if (targetUserId) {
    return await paginateByTargetUser(ctx, filter, opts);
  }
  return await paginateByCreatedAt(ctx, filter, opts);
}

/** sourceGroupId indexで監査ログをページングし、残り条件を後フィルタする。 */
async function paginateSourceGroupAuditLogs(
  ctx: Pick<QueryCtx, "db">,
  filter: AuditLogFilter,
  opts: AuditLogPaginationOptions,
) {
  const { from, to, action, actorUserId, targetUserId, groupId } = filter;
  const scoped = ctx.db
    .query("systemAdminAuditLogs")
    .withIndex("by_source_group_id_and_created_at", (q) =>
      q
        .eq("sourceGroupId", groupId as Id<"groups">)
        .gte("createdAt", from)
        .lte("createdAt", to),
    )
    .order("desc");
  if (action || actorUserId || targetUserId) {
    return await scoped
      .filter((q) =>
        q.and(
          ...[
            action ? q.eq(q.field("action"), action) : undefined,
            actorUserId ? q.eq(q.field("actorUserId"), actorUserId as Id<"users">) : undefined,
            targetUserId ? q.eq(q.field("targetUserId"), targetUserId as Id<"users">) : undefined,
          ].filter(
            (condition): condition is NonNullable<typeof condition> => condition !== undefined,
          ),
        ),
      )
      .paginate(opts);
  }
  return await scoped.paginate(opts);
}

/** targetGroupId indexで監査ログをページングし、残り条件を後フィルタする。 */
async function paginateTargetGroupAuditLogs(
  ctx: Pick<QueryCtx, "db">,
  filter: AuditLogFilter,
  opts: AuditLogPaginationOptions,
) {
  const { from, to, action, actorUserId, targetUserId, groupId } = filter;
  const scoped = ctx.db
    .query("systemAdminAuditLogs")
    .withIndex("by_target_group_id_and_created_at", (q) =>
      q
        .eq("targetGroupId", groupId as Id<"groups">)
        .gte("createdAt", from)
        .lte("createdAt", to),
    )
    .order("desc");
  if (action || actorUserId || targetUserId) {
    return await scoped
      .filter((q) =>
        q.and(
          ...[
            action ? q.eq(q.field("action"), action) : undefined,
            actorUserId ? q.eq(q.field("actorUserId"), actorUserId as Id<"users">) : undefined,
            targetUserId ? q.eq(q.field("targetUserId"), targetUserId as Id<"users">) : undefined,
          ].filter(
            (condition): condition is NonNullable<typeof condition> => condition !== undefined,
          ),
        ),
      )
      .paginate(opts);
  }
  return await scoped.paginate(opts);
}

/** targetKind=group の targetId indexで監査ログをページングし、残り条件を後フィルタする。 */
async function paginateDirectGroupAuditLogs(
  ctx: Pick<QueryCtx, "db">,
  filter: AuditLogFilter,
  opts: AuditLogPaginationOptions,
) {
  const { from, to, action, actorUserId, targetUserId, groupId } = filter;
  const scoped = ctx.db
    .query("systemAdminAuditLogs")
    .withIndex("by_target_kind_and_target_id_and_created_at", (q) =>
      q
        .eq("targetKind", "group")
        .eq("targetId", groupId)
        .gte("createdAt", from)
        .lte("createdAt", to),
    )
    .order("desc");
  if (action || actorUserId || targetUserId) {
    return await scoped
      .filter((q) =>
        q.and(
          ...[
            action ? q.eq(q.field("action"), action) : undefined,
            actorUserId ? q.eq(q.field("actorUserId"), actorUserId as Id<"users">) : undefined,
            targetUserId ? q.eq(q.field("targetUserId"), targetUserId as Id<"users">) : undefined,
          ].filter(
            (condition): condition is NonNullable<typeof condition> => condition !== undefined,
          ),
        ),
      )
      .paginate(opts);
  }
  return await scoped.paginate(opts);
}

/** groupRelationに対応するgroup scoped indexでページングする。 */
async function paginateGroupedAuditLogs(
  ctx: Pick<QueryCtx, "db">,
  filter: AuditLogFilter,
  opts: AuditLogPaginationOptions,
) {
  // groupId は関係の種類ごとに index で読む。sourceGroupId / targetGroupId /
  // targetKind=group の targetId の OR は index では表せず、監査ログ全体を
  // 読む .filter() は増え続けるテーブルで読み取り上限に当たるため使わない。
  const relation = filter.groupRelation ?? "direct";
  if (relation === "source") return paginateSourceGroupAuditLogs(ctx, filter, opts);
  if (relation === "target") return paginateTargetGroupAuditLogs(ctx, filter, opts);
  return paginateDirectGroupAuditLogs(ctx, filter, opts);
}

/** 監査ログをfilterに対応するindexでページングする。 */
async function paginateAuditLogs(
  ctx: Pick<QueryCtx, "db">,
  filter: AuditLogFilter,
  opts: AuditLogPaginationOptions,
) {
  return filter.groupId
    ? paginateGroupedAuditLogs(ctx, filter, opts)
    : paginateUngroupedAuditLogs(ctx, filter, opts);
}

/** 監査ログのConvex readerを作る。 */
export function createSystemAdminAuditLogReader(
  ctx: Pick<QueryCtx, "db">,
): SystemAdminAuditLogReader {
  return {
    async paginate(filter, opts) {
      const page = await paginateAuditLogs(ctx, filter, opts);
      return { ...page, page: page.page.map(auditDocToRecord) };
    },
  };
}

export function createSystemAdminAuditLogStore(
  ctx: Pick<MutationCtx, "db">,
): SystemAdminAuditLogStore {
  return {
    ...createSystemAdminAuditLogReader(ctx),
    async insert(fields) {
      return await ctx.db.insert("systemAdminAuditLogs", {
        ...fields,
        ...maskAuditLogEmails(fields),
      } as Omit<Doc<"systemAdminAuditLogs">, "_id" | "_creationTime">);
    },
  };
}
