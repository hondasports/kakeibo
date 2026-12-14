/**
 * 自動登録の Convex アダプタ。
 * 認証コンテキストを持たない internal mutation（解析確定・LINE 連携）から
 * 下書きの作成者を actor として登録するときに使う。
 */
import type { MutationCtx } from "../../../convex/_generated/server";
import type { Id } from "../../../convex/_generated/dataModel";
import { requireGroupMembershipForUserInGroup } from "../../../convex/groups/membership";
import { AUTO_REGISTRATION_ACTOR_UNAVAILABLE_MESSAGE } from "../../domain/aiExpenseDrafts/autoRegistrationError";
import {
  autoRegisterReadyDraft,
  type AutoRegisterReadyDraftOutcome,
} from "../../usecase/aiExpenseDrafts/autoRegisterReadyDraft";
import { createAiExpenseDraftDeps } from "./draftUsecaseDeps";

/**
 * 下書きの作成者を actor として自動登録する。
 * 呼び出し元の mutation と同じ transaction で実行し、下書きの状態確認・
 * 支出エントリ作成・registered 遷移を atomic にする。
 */
export async function autoRegisterReadyDraftAsCreator(
  ctx: MutationCtx,
  args: { draftId: Id<"aiExpenseDrafts"> },
): Promise<AutoRegisterReadyDraftOutcome> {
  const draft = await ctx.db.get(args.draftId);
  if (draft === null) {
    return { outcome: "not_ready" };
  }
  const userId = draft.createdByUserId;
  if (userId === undefined) {
    // 作成者を持たない古い下書きは自動登録の actor を決められない。
    // 一覧からの手動登録に委ねるため、理由だけを残す。
    if (draft.status === "ready") {
      await ctx.db.patch(args.draftId, {
        autoRegistrationError: AUTO_REGISTRATION_ACTOR_UNAVAILABLE_MESSAGE,
        updatedAt: Date.now(),
      });
      return { outcome: "failed", reason: AUTO_REGISTRATION_ACTOR_UNAVAILABLE_MESSAGE };
    }
    return { outcome: "not_ready" };
  }
  return await autoRegisterReadyDraft(
    { groupId: draft.groupId, userId },
    createAiExpenseDraftDeps(ctx),
    {
      draftId: args.draftId,
      ensureActor: async () => {
        await requireGroupMembershipForUserInGroup(ctx, userId, draft.groupId);
      },
    },
  );
}
