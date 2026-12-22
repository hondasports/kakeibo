import CloseIcon from "@mui/icons-material/Close";
import {
  Alert,
  Box,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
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
import {
  ReviewDialogLoadingState,
  ReviewDialogNotFound,
  ReviewDialogSaveStateText,
  ReviewReceiptImageAside,
  ReviewReceiptImageCollapsible,
} from "./ReviewDialogStateSections";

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

type DerivedState = ReturnType<typeof useReviewDialogDerivedState>;
type Controller = ReturnType<typeof useReviewDialogController>;

/** 下書き確認の画像・入力・判定セクションを組み立てる。 */
function ReviewDialogWorkspace({
  dialogProps,
  derived,
  controller,
  collapseResetKey,
}: {
  dialogProps: ReviewDialogProps;
  derived: DerivedState;
  controller: Controller;
  collapseResetKey: string;
}) {
  const {
    categories,
    reviewForm: form,
    reviewError,
    imageDataUrl,
    onFieldChange,
    selectedReviewDraft: sourceDraft,
  } = dialogProps;
  const {
    amountConfirmed,
    bannerGuidance,
    basisConflictItemCount,
    busy,
    categoryNames,
    checks,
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
    unresolvedTaxItemCount,
  } = derived;
  const {
    expanded,
    goTo,
    openExpanded,
    register,
    taxDetails,
    toggleDocument,
    toggleExpanded,
    toggleTaxDetail,
  } = controller;
  return (
    <>
      {!categories.length && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          カテゴリを読み込めていません。カテゴリ設定と接続状態を確認してください。
        </Alert>
      )}
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: imageDataUrl
            ? { xs: "minmax(0,1fr)", md: "minmax(220px,0.7fr) minmax(0,1.3fr)" }
            : "minmax(0,1fr)",
          gap: 3,
          alignItems: "start",
        }}
      >
        {imageDataUrl && <ReviewReceiptImageAside imageDataUrl={imageDataUrl} />}
        <Stack spacing={2.5} sx={{ minWidth: 0 }}>
          {imageDataUrl && <ReviewReceiptImageCollapsible imageDataUrl={imageDataUrl} />}
          <ReviewDialogSaveStateText
            busy={busy}
            reviewError={reviewError}
            requiredCount={required.length}
            submitLabel={submitLabel}
          />
          <Typography variant="caption" sx={{ color: "text.secondary" }}>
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
            collapseGuidance={guidance}
            amountMatched={checks.amount.status === "matched"}
            collapseResetKey={collapseResetKey}
            expanded={expanded}
            taxDetails={taxDetails}
            busy={busy}
            categories={categories}
            categoryNames={categoryNames}
            isCategorySplit={dialogProps.isCategorySplit}
            draft={draft}
            totalOnly={totalOnly}
            taxModelActive={taxModelActive}
            taxUpdatingItemId={dialogProps.taxUpdatingItemId}
            register={register}
            onToggleItem={toggleExpanded}
            onOpenItem={openExpanded}
            onToggleTaxDetail={toggleTaxDetail}
            onCategorySplitChange={dialogProps.onCategorySplitChange}
            onAddItem={dialogProps.onAddItem}
            onRemoveItem={dialogProps.onRemoveItem}
            onItemChange={dialogProps.onItemChange}
            onAssignCategoryToItems={dialogProps.onAssignCategoryToItems}
            onDiscountTargetChange={dialogProps.onDiscountTargetChange}
            onTaxRateChange={dialogProps.onTaxRateChange}
            onConfirmItemTax={dialogProps.onConfirmItemTax}
            onAmountBasisChange={dialogProps.onAmountBasisChange}
          />
          <ReviewDialogReferenceSection
            draft={draft}
            open={expanded.reference ?? false}
            busy={busy}
            register={register}
            onToggle={() => toggleExpanded("reference")}
            onResetToAiInterpretation={dialogProps.onResetToAiInterpretation}
          />
        </Stack>
      </Box>
    </>
  );
}

export function ReviewDialog(props: ReviewDialogProps) {
  const {
    open,
    categories,
    selectedReviewDraft: sourceDraft,
    reviewForm: form,
    reviewItems: sourceItems,
    onSubmit,
    reviewError,
    isReviewDraftLoading,
    isReviewDraftNotFound,
  } = props;
  const derived = useReviewDialogDerivedState({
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
  const {
    amountConfirmed,
    basisConflictItemCount,
    busy,
    checkMismatchCount,
    draft,
    recommendationCount,
    required,
    totalOnly,
    unavailable,
    unresolvedTaxItemCount,
  } = derived;

  const small = useMediaQuery(useTheme().breakpoints.down("sm"));
  const dialogKey = `${draft?._id ?? ""}:${open}`;
  const controller = useReviewDialogController({
    dialogKey,
    form,
    items: derived.items,
    required,
    onSubmit,
  });
  const { goTo, localError, save } = controller;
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
          <ReviewDialogLoadingState />
        ) : isReviewDraftNotFound ? (
          <ReviewDialogNotFound onClose={props.onClose} />
        ) : (
          <ReviewDialogWorkspace
            dialogProps={props}
            derived={derived}
            controller={controller}
            collapseResetKey={dialogKey}
          />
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
