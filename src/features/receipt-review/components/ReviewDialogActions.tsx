import { Alert, Box, Button, DialogActions } from "@mui/material";
import { resolveReviewFooterStatus } from "./reviewDialogActionsModel";
import { ReviewDialogStatus } from "./ReviewDialogStatus";

export function getReviewSubmitLabel({
  requiredCount,
  totalOnly,
  checkMismatchCount = 0,
  recommendationCount,
}: {
  requiredCount: number;
  totalOnly: boolean;
  checkMismatchCount?: number;
  recommendationCount: number;
}): string {
  if (requiredCount > 0) {
    return "修正が必要な項目へ";
  }
  if (totalOnly) {
    return "レシート合計だけ保存";
  }
  if (checkMismatchCount > 0 || recommendationCount > 0) {
    return "下書きを保存";
  }
  return "この内容で保存";
}

export function ReviewDialogActions({
  unavailable = false,
  reviewError,
  busy,
  requiredCount,
  checkMismatchCount = 0,
  recommendationCount,
  unresolvedTaxItemCount = 0,
  basisConflictItemCount = 0,
  totalOnly,
  amountConfirmed = false,
  onClose,
  onSubmit,
  onReviewRequired,
}: {
  unavailable?: boolean;
  reviewError: string;
  busy: boolean;
  /** 入力バリデーション由来の修正必須件数 */
  requiredCount: number;
  /** 金額確認・税率別集計の不一致件数 */
  checkMismatchCount?: number;
  /** 確認推奨件数（比較不能を含む） */
  recommendationCount: number;
  /** 税率または税込／税抜が未確定の明細数 */
  unresolvedTaxItemCount?: number;
  /** レシートの税内訳と税込／税抜設定が一致しない明細数 */
  basisConflictItemCount?: number;
  totalOnly: boolean;
  /** 金額が一致し登録額も決まっている。処理中でなければ状態文言を出さない（Issue #1563） */
  amountConfirmed?: boolean;
  onClose: () => void;
  onSubmit: () => void;
  onReviewRequired: () => void;
}) {
  const status = resolveReviewFooterStatus({
    busy,
    requiredCount,
    checkMismatchCount,
    recommendationCount,
    unresolvedTaxItemCount,
    basisConflictItemCount,
    amountConfirmed,
  });
  const submitLabel = getReviewSubmitLabel({
    requiredCount,
    totalOnly,
    checkMismatchCount,
    recommendationCount,
  });

  return (
    <Box
      sx={{
        borderTop: "1px solid",
        borderColor: "divider",
        bgcolor: "background.paper",
        px: { xs: 2, sm: 3 },
        pt: 1,
        pb: "calc(env(safe-area-inset-bottom) + 8px)",
      }}
    >
      {reviewError && (
        <Alert severity="error" aria-live="assertive" sx={{ mb: 1 }}>
          {reviewError} 入力は残っています。確認してもう一度保存してください。
        </Alert>
      )}
      <ReviewDialogStatus status={status} recommendationCount={recommendationCount} />
      <DialogActions sx={{ px: 0, py: 1, gap: 1 }}>
        <Button
          disabled={busy}
          onClick={onClose}
          type="button"
          sx={{ display: { xs: "none", sm: "inline-flex" } }}
        >
          閉じる
        </Button>
        <Button
          disabled={busy || unavailable}
          onClick={requiredCount ? onReviewRequired : onSubmit}
          type="button"
          variant="contained"
          sx={{ flexGrow: { xs: 1, sm: 0 } }}
        >
          {submitLabel}
        </Button>
      </DialogActions>
    </Box>
  );
}
