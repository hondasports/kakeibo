/**
 * 既にあるシステム管理の監査ログのメールアドレスを伏せる、一回限りの内部 migration（#2058）。
 * 新しい監査ログは、書き込むときに同じ規則（lib/domain/systemAdmin/auditLogMasking.ts）で伏せている。
 * 行は消さず、伏せる項目以外は変えない。
 *
 * 【伏せたアドレスは元に戻せない】
 *
 * 実行手順（最初は非本番の deployment で行う。本番での実行は、件数を示して承認を得てから）:
 *   1. 件数を調べる（データは変えない。continueCursor が null になるまで、返った値を cursor に渡して足す）
 *      pnpm exec convex run systemAdminAuditLogEmailMaskMigration:count '{}'
 *   2. 実行する（続きは自分で予約する。途中で止まっても、最初から実行し直してよい）
 *      pnpm exec convex run systemAdminAuditLogEmailMaskMigration:executeBatch '{}'
 *   3. もう一度 1 を行い、toMask の合計が 0 であることを確かめる
 *      0 は「伏せる規則に当たる行が無い」ことを表す。理由の文や、名前にアドレスを添えた表示名には、規則で拾えないアドレスが残ることがある（maskEmailsInText の説明）
 *
 * ログ・戻り値は件数だけで、アドレスを含めない。
 */
import { v } from "convex/values";
import { maskAuditLogEmails } from "../lib/domain/systemAdmin/auditLogMasking";
import { internal } from "./_generated/api";
import { internalMutation, internalQuery, type QueryCtx } from "./_generated/server";

const PAGE_SIZE = 100;

const args = { cursor: v.optional(v.union(v.string(), v.null())) };
const returns = v.object({
  toMask: v.number(),
  continueCursor: v.union(v.string(), v.null()),
});

/** 1ページ分の、伏せる行と変更後の値を求める。count と executeBatch が同じ判定を使う。 */
async function planPage(ctx: Pick<QueryCtx, "db">, cursor: string | null) {
  const page = await ctx.db.query("systemAdminAuditLogs").paginate({ cursor, numItems: PAGE_SIZE });
  const patches = page.page.flatMap((log) => {
    const patch = maskAuditLogEmails(log);
    return patch === null ? [] : [{ id: log._id, patch }];
  });
  return { patches, continueCursor: page.isDone ? null : page.continueCursor };
}

export const count = internalQuery({
  args,
  returns,
  handler: async (ctx, { cursor }) => {
    const { patches, continueCursor } = await planPage(ctx, cursor ?? null);
    return { toMask: patches.length, continueCursor };
  },
});

export const executeBatch = internalMutation({
  args,
  returns,
  handler: async (ctx, { cursor }) => {
    const { patches, continueCursor } = await planPage(ctx, cursor ?? null);
    for (const { id, patch } of patches) await ctx.db.patch(id, patch);
    console.log(
      `systemAdminAuditLogEmailMaskMigration: masked=${patches.length} done=${continueCursor === null}`,
    );
    if (continueCursor !== null) {
      await ctx.scheduler.runAfter(0, internal.systemAdminAuditLogEmailMaskMigration.executeBatch, {
        cursor: continueCursor,
      });
    }
    return { toMask: patches.length, continueCursor };
  },
});
