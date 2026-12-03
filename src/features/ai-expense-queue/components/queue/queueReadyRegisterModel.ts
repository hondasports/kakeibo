import type { AiExpenseQueueItem } from "../../../../types/aiExpenseQueue";
import type { AiExpenseQueueBatchSummary } from "../../types/types";

/** 表示中batchの登録可能IDへ選択IDを絞る。 */
export function selectBatchReadyIds(readyItemIds: string[], selectedReadyIds: string[]) {
  return readyItemIds.filter((id) => selectedReadyIds.includes(id));
}

/** 登録対象IDをbatch有無に応じて決める。 */
export function resolveRegistrationIds({
  readyItemIds,
  selectedReadyIds,
  batchSummary,
}: {
  readyItemIds: string[];
  selectedReadyIds: string[];
  batchSummary?: AiExpenseQueueBatchSummary;
}) {
  return batchSummary ? readyItemIds : selectedReadyIds;
}

/** batch登録を開始できる選択状態か判定する。 */
export function canRegisterReadyBatch({
  batchSummary,
  readyItemIds,
  selectedBatchReadyIds,
}: {
  batchSummary?: AiExpenseQueueBatchSummary;
  readyItemIds: string[];
  selectedBatchReadyIds: string[];
}) {
  return (
    !batchSummary ||
    (batchSummary.isAllReady &&
      readyItemIds.length > 0 &&
      selectedBatchReadyIds.length === readyItemIds.length)
  );
}

/** 確認ダイアログに表示する登録件数を返す。 */
export function countSelectedReadyItems({
  batchSummary,
  selectedBatchReadyIds,
  selectedReadyIds,
}: {
  batchSummary?: AiExpenseQueueBatchSummary;
  selectedBatchReadyIds: string[];
  selectedReadyIds: string[];
}) {
  return batchSummary ? selectedBatchReadyIds.length : selectedReadyIds.length;
}

/** 選択中の登録可能明細の合計金額を返す。 */
export function sumSelectedReadyAmount({
  readyItems,
  selectedReadyIds,
  selectedBatchReadyIds,
  batchSummary,
}: {
  readyItems: AiExpenseQueueItem[];
  selectedReadyIds: string[];
  selectedBatchReadyIds: string[];
  batchSummary?: AiExpenseQueueBatchSummary;
}) {
  return readyItems
    .filter((item) =>
      batchSummary ? selectedBatchReadyIds.includes(item.id) : selectedReadyIds.includes(item.id),
    )
    .reduce((total, item) => total + (item.amountYen ?? 0), 0);
}

/** 登録ボタンを無効化するか判定する。 */
export function isReadyRegisterDisabled({
  canRegisterBatch,
  batchSummary,
  selectedReadyIds,
  registeringIds,
}: {
  canRegisterBatch: boolean;
  batchSummary?: AiExpenseQueueBatchSummary;
  selectedReadyIds: string[];
  registeringIds: string[];
}) {
  return (
    !canRegisterBatch ||
    (!batchSummary && selectedReadyIds.length === 0) ||
    registeringIds.length > 0
  );
}

/** 登録できない理由をユーザー向け文言へ変換する。 */
export function resolveReadyRegisterDisabledReason({
  isRegisterDisabled,
  batchSummary,
  readyItemIds,
  selectedBatchReadyIds,
  selectedReadyIds,
}: {
  isRegisterDisabled: boolean;
  batchSummary?: AiExpenseQueueBatchSummary;
  readyItemIds: string[];
  selectedBatchReadyIds: string[];
  selectedReadyIds: string[];
}) {
  if (!isRegisterDisabled) {
    return null;
  }
  if (batchSummary) {
    if (!batchSummary.isAllReady) {
      if (batchSummary.processingCount > 0) {
        return "解析が終わるまで登録できません";
      }
      const unresolvedCount =
        batchSummary.needsReviewCount + batchSummary.failedCount + batchSummary.missingCount;
      if (unresolvedCount > 0) {
        return "すべての下書きが登録できる状態になると登録できます";
      }
      return "登録済みの下書きを含むため、この追加分はまとめて登録できません";
    }
    if (selectedBatchReadyIds.length !== readyItemIds.length) {
      return selectedBatchReadyIds.length === 0
        ? "登録する下書きにチェックを入れてください"
        : "すべての下書きを選択すると登録できます";
    }
  } else if (selectedReadyIds.length === 0) {
    return "登録する下書きにチェックを入れてください";
  }
  return "登録処理中です";
}
