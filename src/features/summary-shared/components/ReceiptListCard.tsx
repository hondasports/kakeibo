import { useEffect, useId, useRef, useState } from "react";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { Alert, Button, Stack, Typography } from "@mui/material";
import { designTokens } from "../../../designTokens";
import type { CategoryPreview } from "./ReceiptRow";
import type { ReceiptDateFormat, ReceiptItem } from "../types/types";
import { ReceiptBulkActions } from "./ReceiptBulkActions";
import { ReceiptListTable } from "./ReceiptListTable";
import { SummarySurfaceFrame, type SummarySurface } from "./SummarySurface";
import {
  buildOrderedReceiptGroups,
  collectVisibleSelectableItems,
  resolveVisibleReceiptGroups,
  resolveVisibleSelectionState,
} from "./receiptListModel";

/** 週次サマリーの日付ジャンプでスクロール・フォーカスを移す対象。 */
export type ReceiptListFocusTarget = {
  key: string;
  requestId: number;
  scrollBehavior: ScrollBehavior;
};

/** 支出一覧のグループ表示・選択操作・折りたたみを組み立てる。 */
type ReceiptListCardProps = {
  count: number;
  dateFormat?: ReceiptDateFormat;
  emptyMessage?: string;
  heading?: string;
  isLoading: boolean;
  listAriaLabel?: string;
  maxVisibleGroups?: number;
  /** 指定したときだけ、対象グループを展開してスクロール・フォーカスを移す */
  focusTarget?: ReceiptListFocusTarget | null;
  /** true のとき入力順をそのまま表示する。検索結果のようにサーバー側で並び順が決まっている場合に使う */
  preserveOrder?: boolean;
  receipts: ReceiptItem[];
  onDeleteReceipt?: (receipt: ReceiptItem) => void;
  onCopyReceipt?: (receipt: ReceiptItem) => void;
  onEditReceipt?: (receipt: ReceiptItem) => void;
  selectionEnabled?: boolean;
  selectedCount?: number;
  limitMessage?: string;
  previewCategory?: CategoryPreview | null;
  saving?: boolean;
  isSelected?: (receipt: ReceiptItem) => boolean;
  onToggleSelection?: (receipt: ReceiptItem, checked: boolean) => void;
  onSelectVisible?: (receipts: ReceiptItem[]) => void;
  onDeselectVisible?: (receipts: ReceiptItem[]) => void;
  onClearSelection?: () => void;
  onBulkChangeCategory?: () => void;
  onBulkDelete?: () => void;
  weekSummaryPath?: (date: string) => string;
  surface?: SummarySurface;
};

/** 表示するreceipt groupと選択状態を入力順設定から導出する。 */
function useVisibleReceiptGroups({
  expanded,
  isSelected,
  maxVisibleGroups,
  preserveOrder,
  receipts,
}: {
  expanded: boolean;
  isSelected?: (receipt: ReceiptItem) => boolean;
  maxVisibleGroups: number;
  preserveOrder?: boolean;
  receipts: ReceiptItem[];
}) {
  const orderedReceiptGroups = buildOrderedReceiptGroups(receipts, preserveOrder);
  const visibleReceiptGroups = resolveVisibleReceiptGroups(
    orderedReceiptGroups,
    expanded,
    maxVisibleGroups,
  );
  const remainingCount = Math.max(orderedReceiptGroups.length - visibleReceiptGroups.length, 0);
  const visibleItems = collectVisibleSelectableItems(visibleReceiptGroups);
  const { allVisibleSelected, someVisibleSelected } = resolveVisibleSelectionState(
    visibleItems,
    isSelected,
  );
  return {
    allVisibleSelected,
    orderedReceiptGroups,
    remainingCount,
    someVisibleSelected,
    visibleItems,
    visibleReceiptGroups,
  };
}

/** 選択操作と選択上限の警告を表示する。 */
function ReceiptSelectionControls({
  count,
  isLoading,
  limitMessage,
  onBulkChangeCategory,
  onBulkDelete,
  onClearSelection,
  onSelectVisible,
  saving,
  selectedCount,
  selectionEnabled,
  visibleItems,
}: Pick<
  ReceiptListCardProps,
  | "count"
  | "isLoading"
  | "limitMessage"
  | "onBulkChangeCategory"
  | "onBulkDelete"
  | "onClearSelection"
  | "onSelectVisible"
  | "saving"
  | "selectedCount"
  | "selectionEnabled"
> & {
  visibleItems: ReceiptItem[];
}) {
  return (
    <>
      {selectionEnabled && !isLoading && count > 0 && (
        <ReceiptBulkActions
          selectedCount={selectedCount ?? 0}
          saving={saving ?? false}
          visibleItems={visibleItems}
          onBulkChangeCategory={onBulkChangeCategory}
          onBulkDelete={onBulkDelete}
          onSelectVisible={onSelectVisible}
          onClearSelection={onClearSelection}
        />
      )}
      {selectionEnabled && limitMessage && (
        <Alert severity="warning" variant="outlined">
          {limitMessage}
        </Alert>
      )}
    </>
  );
}

/** 一覧の折りたたみ状態を切り替えるbuttonを表示する。 */
function ReceiptListExpandButton({
  count,
  expanded,
  isLoading,
  listId,
  remainingCount,
  setExpanded,
}: {
  count: number;
  expanded: boolean;
  isLoading: boolean;
  listId: string;
  remainingCount: number;
  setExpanded: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  if (isLoading || count === 0 || (remainingCount === 0 && !expanded)) return null;
  return (
    <Button
      aria-controls={listId}
      aria-expanded={expanded}
      endIcon={<ExpandMoreIcon />}
      onClick={() => setExpanded((current) => !current)}
      sx={{
        alignSelf: "center",
        minHeight: designTokens.size.buttonMinHeightSp,
        minWidth: 204,
        ...(expanded && { "& .MuiButton-endIcon": { transform: "rotate(180deg)" } }),
      }}
      variant="outlined"
    >
      {expanded ? "閉じる" : `さらに${remainingCount}件を見る`}
    </Button>
  );
}

export function ReceiptListCard({
  count,
  dateFormat = "monthDay",
  emptyMessage = "まだ支出がありません",
  heading,
  isLoading,
  listAriaLabel = "週次サマリーの支出一覧",
  maxVisibleGroups = 5,
  focusTarget = null,
  receipts,
  onDeleteReceipt,
  onCopyReceipt,
  onEditReceipt,
  selectionEnabled = false,
  selectedCount = 0,
  limitMessage = "",
  previewCategory = null,
  saving = false,
  isSelected,
  onToggleSelection,
  onSelectVisible,
  onDeselectVisible,
  onClearSelection,
  onBulkChangeCategory,
  onBulkDelete,
  weekSummaryPath,
  preserveOrder,
  surface,
}: ReceiptListCardProps) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  // 週次サマリーへの導線は日付のリンクで出すので、操作列の要否には数えない
  const hasRowActions = Boolean(onEditReceipt || onDeleteReceipt || onCopyReceipt);
  const visibleState = useVisibleReceiptGroups({
    expanded,
    isSelected,
    maxVisibleGroups,
    preserveOrder,
    receipts,
  });
  const focusTargetElementRef = useRef<HTMLDivElement | null>(null);
  const completedFocusRequestIdRef = useRef<number | null>(null);
  const isFocusTargetVisible = focusTarget
    ? visibleState.visibleReceiptGroups.some((group) => group.id === focusTarget.key)
    : false;
  const [evaluatedFocusExpansionRequestId, setEvaluatedFocusExpansionRequestId] = useState<
    number | null
  >(null);
  if (focusTarget && !isLoading && evaluatedFocusExpansionRequestId !== focusTarget.requestId) {
    setEvaluatedFocusExpansionRequestId(focusTarget.requestId);
    if (!isFocusTargetVisible) {
      setExpanded(true);
    }
  }

  useEffect(() => {
    if (!focusTarget || completedFocusRequestIdRef.current === focusTarget.requestId) return;
    if (isLoading || !isFocusTargetVisible) return;
    const target = focusTargetElementRef.current;
    if (!target) return;
    completedFocusRequestIdRef.current = focusTarget.requestId;
    target.scrollIntoView?.({ behavior: focusTarget.scrollBehavior, block: "center" });
    target.focus({ preventScroll: true });
  }, [focusTarget, isFocusTargetVisible, isLoading]);

  return (
    <SummarySurfaceFrame
      className="weekly-receipt-panel"
      contentClassName="receipt-list-card-content"
      contentSx={{ p: 2.5 }}
      surface={surface}
    >
      <Stack spacing={2}>
        <Typography component="h2" variant="h6">
          {heading ?? `支出一覧（${visibleState.orderedReceiptGroups.length}件）`}
        </Typography>
        <ReceiptSelectionControls
          count={count}
          isLoading={isLoading}
          limitMessage={limitMessage}
          onBulkChangeCategory={onBulkChangeCategory}
          onBulkDelete={onBulkDelete}
          onClearSelection={onClearSelection}
          onSelectVisible={onSelectVisible}
          saving={saving}
          selectedCount={selectedCount}
          selectionEnabled={selectionEnabled}
          visibleItems={visibleState.visibleItems}
        />
        <ReceiptListTable
          listId={listId}
          listAriaLabel={listAriaLabel}
          selectionEnabled={selectionEnabled}
          hasRowActions={hasRowActions}
          dateFormat={dateFormat}
          isLoading={isLoading}
          count={count}
          emptyMessage={emptyMessage}
          visibleReceiptGroups={visibleState.visibleReceiptGroups}
          visibleItems={visibleState.visibleItems}
          allVisibleSelected={visibleState.allVisibleSelected}
          someVisibleSelected={visibleState.someVisibleSelected}
          saving={saving}
          previewCategory={previewCategory}
          isSelected={isSelected}
          onToggleSelection={onToggleSelection}
          onSelectVisible={onSelectVisible}
          onDeselectVisible={onDeselectVisible}
          onCopyReceipt={onCopyReceipt}
          onDeleteReceipt={onDeleteReceipt}
          onEditReceipt={onEditReceipt}
          weekSummaryPath={weekSummaryPath}
          focusTargetKey={focusTarget?.key}
          focusTargetRef={focusTargetElementRef}
        />
        <ReceiptListExpandButton
          count={count}
          expanded={expanded}
          isLoading={isLoading}
          listId={listId}
          remainingCount={visibleState.remainingCount}
          setExpanded={setExpanded}
        />
      </Stack>
    </SummarySurfaceFrame>
  );
}
