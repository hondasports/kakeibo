import type { Doc, Id } from "../../../convex/_generated/dataModel";
import type { MutationCtx } from "../../../convex/_generated/server";
import { requireGroupMembership } from "../../../convex/groups/membership";
import { updateAiExpenseDraftForReview } from "../../usecase/aiExpenseDrafts/updateForReview";
import { autoRegisterReadyDraft } from "../../usecase/aiExpenseDrafts/autoRegisterReadyDraft";
import type { UpdateForReviewArgs } from "./reviewValidation";
import { createAiExpenseDraftDeps } from "./draftUsecaseDeps";
import { draftFieldsToDoc } from "./draftRecordMapping";

/** ハンドラ互換のグルー。実装は lib/usecase/aiExpenseDrafts/updateForReview。 */
export async function updateForReviewHandler(
  ctx: MutationCtx,
  args: UpdateForReviewArgs,
): Promise<Doc<"aiExpenseDrafts">> {
  const { groupId, userId } = await requireGroupMembership(ctx);
  // 旧クライアントの送信を拒否しないため受け付けるが、明細を上書きしない。
  const {
    priceTaxTreatment: _priceTaxTreatment,
    taxRateComposition: _taxRateComposition,
    ...review
  } = args;
  const deps = createAiExpenseDraftDeps(ctx);
  const result = await updateAiExpenseDraftForReview({ groupId, userId }, deps, review);
  // レビュー修正で ready になった下書きは、保存と同じ transaction で支出エントリへ登録する。
  // 登録済みの下書きは usecase 側のリコンサイルが済んでおり、ここでは no-op になる（#1766）。
  if (result.status === "ready") {
    await autoRegisterReadyDraft({ groupId, userId }, deps, { draftId: args.draftId });
    const updated = await ctx.db.get(args.draftId as Id<"aiExpenseDrafts">);
    if (updated !== null) {
      return updated;
    }
  }
  return draftFieldsToDoc(result);
}
