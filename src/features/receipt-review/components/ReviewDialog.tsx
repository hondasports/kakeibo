import CloseIcon from "@mui/icons-material/Close";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  Skeleton,
  Stack,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import type {
  AiExpenseDraft,
  ReviewFormValues,
  ReviewItemValues,
} from "../../../../lib/domain/aiExpenseDrafts/reviewTypes";
import type { AiExpenseQueueCategory } from "../../../types/aiExpenseQueue";
import type { AmountBasis } from "../../../../lib/domain/receipt/tax/types";
import { ReviewDialogActions } from "./ReviewDialogActions";
import { ReviewDialogBasicsSection } from "./ReviewDialogBasicsSection";
import { ReviewDialogItemsSection } from "./ReviewDialogItemsSection";
import { ReviewDialogReferenceSection } from "./ReviewDialogReferenceSection";
import { ReviewCheckChips } from "./ReviewCheckChips";
import { ReviewCheckCards } from "./ReviewCheckCards";
import { ReviewStatusBanner } from "./ReviewStatusBanner";
import { useReviewDialogController } from "../hooks/useReviewDialogController";
import { useReviewDialogDerivedState } from "../hooks/useReviewDialogDerivedState";

type ReviewDialogProps = {
  open: boolean;
  categories: AiExpenseQueueCategory[];
  isReviewDraftLoading: boolean;
  isReviewDraftNotFound: boolean;
  selectedReviewDraft: AiExpenseDraft | null;
  reviewError: string;
  reviewForm: ReviewFormValues;
  reviewItems: ReviewItemValues[];
  persistedReviewItems?: AiExpenseDraft["items"];
  isCategorySplit: boolean;
  reviewSubmitting: boolean;
  onClose: () => void;
  onFieldChange: (field: keyof ReviewFormValues, value: string) => void;
  onItemChange: (
    itemId: string,
    field: keyof Pick<ReviewItemValues, "itemName" | "amountYen" | "categoryId" | "lineType">,
    value: string,
  ) => void;
  onAddItem: () => void;
  onRemoveItem: (itemId: string) => void;
  onCategorySplitChange: (split: boolean) => void;
  onAssignCategoryToItems: (itemIds: string[], categoryId: string) => void;
  onDiscountTargetChange: (discountItemId: string, targetItemId: string) => void;
  onSubmit: (
    registerAfterUpdate: boolean,
    registrationModeOverride?: ReviewFormValues["registrationMode"],
  ) => void;
  onResetToAiInterpretation: () => void;
  taxUpdatingItemId?: string | null;
  onTaxRateChange?: (itemId: string, taxRatePercent: 0 | 8 | 10 | null) => void;
  onConfirmItemTax?: (itemId: string, taxRatePercent: 0 | 8 | 10, amountBasis: AmountBasis) => void;
  imageDataUrl?: string;
  onAmountBasisChange?: (itemId: string, amountBasis: AmountBasis) => void;
};

export function ReviewDialog(props: ReviewDialogProps) {
  const {
    open,
    categories,
    selectedReviewDraft: sourceDraft,
    reviewForm: form,
    reviewItems: sourceItems,
    onFieldChange,
    onSubmit,
    reviewError,
    isReviewDraftLoading,
    isReviewDraftNotFound,
  } = props;
  const {
    amountConfirmed,
    bannerGuidance,
    basisConflictItemCount,
    busy,
    categoryNames,
    checks,
    checkMismatchCount,
    draft,
    fixCount,
    guidance,
    items,
    judgment,
    products,
    recommendationCount,
    receiptGuidance,
    required,
    submitLabel,
    taxModelActive,
    totalOnly,
    unavailable,
    unresolvedTaxItemCount,
  } = useReviewDialogDerivedState({
    selectedReviewDraft: sourceDraft,
    reviewForm: form,
    reviewItems: sourceItems,
    persistedReviewItems: props.persistedReviewItems,
    categories,
    reviewSubmitting: props.reviewSubmitting,
    taxUpdatingItemId: props.taxUpdatingItemId,
    isReviewDraftLoading,
    isReviewDraftNotFound,
  });

  const small = useMediaQuery(useTheme().breakpoints.down("sm"));
  const dialogKey = `${draft?._id ?? ""}:${open}`;
  const {
    expanded,
    goTo,
    localError,
    openExpanded,
    register,
    save,
    taxDetails,
    toggleDocument,
    toggleExpanded,
    toggleTaxDetail,
  } = useReviewDialogController({
    dialogKey,
    form,
    items,
    required,
    onSubmit,
  });
  return (
    <Dialog
      open={open}
      onClose={busy ? undefined : props.onClose}
      fullWidth
      fullScreen={small}
      maxWidth="lg"
      slotProps={{
        paper: { sx: { overscrollBehavior: "contain", height: { sm: "min(900px, 92dvh)" } } },
      }}
    >
      <DialogTitle sx={{ pb: 1, display: "flex", alignItems: "center" }}>
        <Box component="span" sx={{ flexGrow: 1 }}>
          下書き確認
        </Box>
        <IconButton
          aria-label="閉じる"
          disabled={busy}
          onClick={props.onClose}
          size="small"
          sx={{ mr: -1 }}
        >
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers sx={{ p: { xs: 2, sm: 3 } }}>
        {isReviewDraftLoading ? (
          <Stack aria-label="下書きを読み込んでいます" role="status" spacing={2}>
            <Skeleton height={20} width="70%" />
            <Skeleton height={44} variant="rounded" />
            <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
              <Skeleton height={44} variant="rounded" />
              <Skeleton height={44} variant="rounded" />
              <Skeleton height={44} variant="rounded" />
            </Stack>
            <Skeleton height={44} variant="rounded" />
            <Stack spacing={1}>
              <Skeleton height={64} variant="rounded" />
              <Skeleton height={64} variant="rounded" />
              <Skeleton height={64} variant="rounded" />
            </Stack>
          </Stack>
        ) : isReviewDraftNotFound ? (
          <Alert
            severity="error"
            action={
              <Button color="inherit" onClick={props.onClose} size="small" type="button">
                閉じる
              </Button>
            }
          >
            下書きが見つかりません。閉じて一覧を更新し、もう一度確認してください。
          </Alert>
        ) : (
          <>
            {!categories.length && (
              <Alert severity="warning" sx={{ mb: 2 }}>
                カテゴリを読み込めていません。カテゴリ設定と接続状態を確認してください。
              </Alert>
            )}
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: props.imageDataUrl
                  ? { xs: "minmax(0,1fr)", md: "minmax(220px,0.7fr) minmax(0,1.3fr)" }
                  : "minmax(0,1fr)",
                gap: 3,
                alignItems: "start",
              }}
            >
              {props.imageDataUrl && (
                <Box
                  component="aside"
                  aria-label="レシート画像"
                  sx={{
                    display: { xs: "none", md: "block" },
                    position: { md: "sticky" },
                    top: 0,
                    minWidth: 0,
                  }}
                >
                  <Typography variant="subtitle2" sx={{ mb: 1 }}>
                    読み取り元のレシート
                  </Typography>
                  <Box
                    component="img"
                    src={props.imageDataUrl}
                    alt="読み取り元のレシート"
                    sx={{
                      width: "100%",
                      maxHeight: "70dvh",
                      objectFit: "contain",
                      objectPosition: "top",
                    }}
                  />
                </Box>
              )}
              <Stack spacing={2.5} sx={{ minWidth: 0 }}>
                {props.imageDataUrl && (
                  <Box
                    component="details"
                    sx={{ display: { xs: "block", md: "none" }, minWidth: 0 }}
                  >
                    <Typography
                      component="summary"
                      variant="body2"
                      color="text.secondary"
                      sx={{ cursor: "pointer" }}
                    >
                      レシート画像を表示
                    </Typography>
                    <Box
                      component="img"
                      src={props.imageDataUrl}
                      alt="読み取り元のレシート"
                      sx={{
                        width: "100%",
                        maxHeight: "50dvh",
                        objectFit: "contain",
                        objectPosition: "top",
                        mt: 1,
                      }}
                    />
                  </Box>
                )}
                <Typography
                  variant="body2"
                  color="text.secondary"
                  aria-label="保存状態"
                  aria-live="polite"
                >
                  {busy
                    ? "変更を保存しています…"
                    : reviewError
                      ? "変更を保存できませんでした。内容を確認して再試行してください。"
                      : required.length > 0
                        ? "修正が必要な項目を直すと下書きに保存できます。登録は一覧の「登録する」から行います。"
                        : `入力した内容は「${submitLabel}」で下書きに保存されます。登録は一覧の「登録する」から行います。`}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  閉じると未保存の入力は失われます。
                </Typography>
                <ReviewDialogBasicsSection
                  form={form}
                  categories={categories}
                  documentOpen={expanded.document ?? form.documentType === "unknown"}
                  busy={busy}
                  register={register}
                  onToggleDocument={() => toggleDocument(form.documentType === "unknown")}
                  onFieldChange={onFieldChange}
                />
                {!amountConfirmed && (
                  <ReviewCheckChips
                    fixCount={fixCount}
                    recommendationCount={recommendationCount}
                    basisConflictItemCount={basisConflictItemCount}
                    unresolvedTaxItemCount={unresolvedTaxItemCount}
                  />
                )}
                <ReviewStatusBanner
                  checks={checks}
                  amountTaxResolved={judgment.status !== "unresolved"}
                  amountConfirmed={amountConfirmed}
                  itemCount={items.length}
                  issues={amountConfirmed ? [] : bannerGuidance}
                  unresolvedTaxItemCount={unresolvedTaxItemCount}
                  taxModelActive={taxModelActive}
                  receiptIssues={amountConfirmed ? [] : receiptGuidance}
                  busy={busy}
                  onJump={goTo}
                />
                {!amountConfirmed && (
                  <ReviewCheckCards
                    amount={checks.amount}
                    taxRate={checks.taxRate}
                    evidence={sourceDraft?.receiptTaxDecision?.evidence}
                  />
                )}
                <ReviewDialogItemsSection
                  items={items}
                  products={products}
                  guidance={amountConfirmed ? [] : guidance}
                  expanded={expanded}
                  taxDetails={taxDetails}
                  busy={busy}
                  categories={categories}
                  categoryNames={categoryNames}
                  isCategorySplit={props.isCategorySplit}
                  draft={draft}
                  totalOnly={totalOnly}
                  taxModelActive={taxModelActive}
                  taxUpdatingItemId={props.taxUpdatingItemId}
                  register={register}
                  onToggleItem={toggleExpanded}
                  onOpenItem={openExpanded}
                  onToggleTaxDetail={toggleTaxDetail}
                  onCategorySplitChange={props.onCategorySplitChange}
                  onAddItem={props.onAddItem}
                  onRemoveItem={props.onRemoveItem}
                  onItemChange={props.onItemChange}
                  onAssignCategoryToItems={props.onAssignCategoryToItems}
                  onDiscountTargetChange={props.onDiscountTargetChange}
                  onTaxRateChange={props.onTaxRateChange}
                  onConfirmItemTax={props.onConfirmItemTax}
                  onAmountBasisChange={props.onAmountBasisChange}
                />
                <ReviewDialogReferenceSection
                  draft={draft}
                  open={expanded.reference ?? false}
                  busy={busy}
                  register={register}
                  onToggle={() => toggleExpanded("reference")}
                  onResetToAiInterpretation={props.onResetToAiInterpretation}
                />
              </Stack>
            </Box>
          </>
        )}
      </DialogContent>
      <ReviewDialogActions
        reviewError={localError || reviewError}
        busy={busy}
        unavailable={unavailable}
        requiredCount={required.length}
        checkMismatchCount={checkMismatchCount}
        recommendationCount={recommendationCount}
        unresolvedTaxItemCount={unresolvedTaxItemCount}
        basisConflictItemCount={basisConflictItemCount}
        totalOnly={totalOnly}
        amountConfirmed={amountConfirmed}
        onClose={props.onClose}
        onSubmit={save}
        onReviewRequired={() => goTo(required[0]?.target ?? "basics")}
      />
    </Dialog>
  );
}
