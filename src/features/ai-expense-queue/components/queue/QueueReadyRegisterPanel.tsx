import { Button, Stack, Typography } from "@mui/material";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import type { AiExpenseQueueItem } from "../../../../types/aiExpenseQueue";
import type { AiExpenseQueueBatchSummary } from "../../types/types";
import { formatYen } from "../../../../../lib/domain/common/currency";
import { BulkRegisterConfirmDialog } from "../BulkRegisterConfirmDialog";
import { useQueueReadyRegisterConfirmation } from "./useQueueReadyRegisterConfirmation";
import {
  canRegisterReadyBatch,
  countSelectedReadyItems,
  isReadyRegisterDisabled,
  resolveReadyRegisterDisabledReason,
  resolveRegistrationIds,
  selectBatchReadyIds,
  sumSelectedReadyAmount,
} from "./queueReadyRegisterModel";

type QueueReadyRegisterPanelProps = {
  readyItems: AiExpenseQueueItem[];
  selectedReadyIds: string[];
  registeringIds: string[];
  onRegisterReady: (itemIds?: string[]) => Promise<void>;
  batchSummary?: AiExpenseQueueBatchSummary;
};

type ReadyRegisterState = {
  canRegisterBatch: boolean;
  disabledReason: string | null;
  disabledReasonId: string;
  isRegisterDisabled: boolean;
  registrationIds: string[] | undefined;
  selectedBatchReadyIds: string[];
  selectedCount: number;
  selectedTotalAmountYen: number;
};

/** 一括登録ボタンの対象件数・合計・不可理由を導出する。 */
function deriveReadyRegisterState({
  batchSummary,
  readyItems,
  registeringIds,
  selectedReadyIds,
}: {
  batchSummary?: AiExpenseQueueBatchSummary;
  readyItems: AiExpenseQueueItem[];
  registeringIds: string[];
  selectedReadyIds: string[];
}): ReadyRegisterState {
  const readyItemIds = readyItems.map((item) => item.id);
  const selectedBatchReadyIds = selectBatchReadyIds(readyItemIds, selectedReadyIds);
  const registrationIds = resolveRegistrationIds({
    readyItemIds,
    selectedReadyIds,
    batchSummary,
  });
  const canRegisterBatch = canRegisterReadyBatch({
    batchSummary,
    readyItemIds,
    selectedBatchReadyIds,
  });
  const selectedCount = countSelectedReadyItems({
    batchSummary,
    selectedBatchReadyIds,
    selectedReadyIds,
  });
  const selectedTotalAmountYen = sumSelectedReadyAmount({
    readyItems,
    selectedReadyIds,
    selectedBatchReadyIds,
    batchSummary,
  });
  const isRegisterDisabled = isReadyRegisterDisabled({
    canRegisterBatch,
    batchSummary,
    selectedReadyIds,
    registeringIds,
  });
  const disabledReason = resolveReadyRegisterDisabledReason({
    isRegisterDisabled,
    batchSummary,
    readyItemIds,
    selectedBatchReadyIds,
    selectedReadyIds,
  });
  return {
    canRegisterBatch,
    disabledReason,
    disabledReasonId: `queue-register-disabled-reason-${batchSummary?.batchId ?? "default"}`,
    isRegisterDisabled,
    registrationIds,
    selectedBatchReadyIds,
    selectedCount,
    selectedTotalAmountYen,
  };
}

/** batch内の解析状況サマリ文言を表示する。 */
function QueueReadyBatchStatusText({ batchSummary }: { batchSummary: AiExpenseQueueBatchSummary }) {
  return (
    <>
      <Typography variant="body2">
        今回の追加 {batchSummary.registeredCount}/{batchSummary.totalCount}件を登録しました
      </Typography>
      <Typography color="text.secondary" variant="body2">
        {[
          batchSummary.readyCount > 0 && `登録できなかったもの ${batchSummary.readyCount}件`,
          batchSummary.queuedCount > 0 && `解析待ち ${batchSummary.queuedCount}件`,
          batchSummary.analyzingCount > 0 && `解析中 ${batchSummary.analyzingCount}件`,
          batchSummary.needsReviewCount > 0 && `確認待ち ${batchSummary.needsReviewCount}件`,
          batchSummary.failedCount > 0 && `読み取り失敗 ${batchSummary.failedCount}件`,
          batchSummary.missingCount > 0 && `読み取り結果待ち ${batchSummary.missingCount}件`,
        ]
          .filter(Boolean)
          .join(" ・ ") || "すべて登録しました"}
      </Typography>
    </>
  );
}

/** 登録対象件数の説明を表示する。 */
function QueueReadyRegisterDescription({
  batchSummary,
  readyItems,
  selectedReadyIds,
  selectedTotalAmountYen,
}: {
  batchSummary?: AiExpenseQueueBatchSummary;
  readyItems: AiExpenseQueueItem[];
  selectedReadyIds: string[];
  selectedTotalAmountYen: number;
}) {
  if (batchSummary) {
    return <QueueReadyBatchStatusText batchSummary={batchSummary} />;
  }
  return (
    <Typography variant="body2">
      登録できる下書きが{readyItems.length}件あります
      {selectedReadyIds.length > 0 &&
        `（選択中 ${selectedReadyIds.length}件 / 合計 ${formatYen(selectedTotalAmountYen)}）`}
    </Typography>
  );
}

export function QueueReadyRegisterPanel({
  readyItems,
  selectedReadyIds,
  registeringIds,
  onRegisterReady,
  batchSummary,
}: QueueReadyRegisterPanelProps) {
  const {
    disabledReason,
    disabledReasonId,
    isRegisterDisabled,
    registrationIds,
    selectedCount,
    selectedTotalAmountYen,
  } = deriveReadyRegisterState({
    batchSummary,
    readyItems,
    registeringIds,
    selectedReadyIds,
  });
  const { confirmInFlight, confirmOpen, handleConfirmRegister, setConfirmOpen } =
    useQueueReadyRegisterConfirmation({ onRegisterReady, registrationIds });

  if (readyItems.length === 0 && !batchSummary) {
    return null;
  }

  // 自動登録が主経路なので、まとめて登録は自動登録に失敗した下書き（ready）への
  // 再試行としてだけ出す。batch 内に再試行対象が無いときはボタンごと出さない。
  const showRegisterButton = !batchSummary || readyItems.length > 0;

  return (
    <Stack spacing={1}>
      <QueueReadyRegisterDescription
        batchSummary={batchSummary}
        readyItems={readyItems}
        selectedReadyIds={selectedReadyIds}
        selectedTotalAmountYen={selectedTotalAmountYen}
      />
      {showRegisterButton && (
        <Button
          aria-describedby={disabledReason ? disabledReasonId : undefined}
          color="primary"
          startIcon={<CheckCircleIcon />}
          disabled={isRegisterDisabled}
          onClick={() => setConfirmOpen(true)}
          type="button"
          variant="contained"
          sx={{ alignSelf: { xs: "stretch", md: "flex-start" } }}
        >
          まとめて登録（{batchSummary ? readyItems.length : selectedReadyIds.length}件）
        </Button>
      )}
      {showRegisterButton && disabledReason && (
        <Typography color="text.secondary" id={disabledReasonId} variant="body2">
          {disabledReason}
        </Typography>
      )}

      <BulkRegisterConfirmDialog
        confirmDisabled={confirmInFlight || registeringIds.length > 0}
        count={selectedCount}
        open={confirmOpen}
        totalAmountYen={selectedTotalAmountYen}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void handleConfirmRegister()}
      />
    </Stack>
  );
}
