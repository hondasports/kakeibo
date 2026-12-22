/**
 * ReceiptRepository の Convex 実装。
 * domain 層の型（string ID）と Convex の Id<> の変換をここで吸収する。
 */
import type { MutationCtx } from "../../../convex/_generated/server";
import type { Id } from "../../../convex/_generated/dataModel";
import { docToFieldsWithId } from "../docMapping";
import type { ReceiptUpdatePatch } from "../../domain/receipt/receipt";
import type { ReceiptRepository } from "../../domain/receipt/receiptRepository";

export function createReceiptRepository(ctx: Pick<MutationCtx, "db">): ReceiptRepository {
  return {
    async findById(id) {
      const doc = await ctx.db.get(id as Id<"receipts">);
      return doc === null ? null : docToFieldsWithId(doc);
    },
    async patch(id, patch: ReceiptUpdatePatch & { updatedAt: number }) {
      // Convex の patch は undefined を「フィールド削除」と解釈するため、
      // 指定のなかったキーは patch オブジェクトに含めてはいけない。
      const { categoryId, ...rest } = patch;
      await ctx.db.patch(id as Id<"receipts">, {
        ...rest,
        ...(categoryId !== undefined ? { categoryId: categoryId as Id<"categories"> } : {}),
      });
    },
    async delete(id) {
      await ctx.db.delete(id as Id<"receipts">);
    },
  };
}
