import { useState } from "react";
import { Box, Button, Chip, Stack, Typography } from "@mui/material";
import {
  queueSectionDescriptions,
  queueSectionLabels,
} from "../../../receipt-review/components/labels";
import type { AiExpenseQueueItem, QueueSectionKey } from "../../../../types/aiExpenseQueue";
import { QueueItemCard } from "./QueueItemCard";

type QueueSectionItemHandlers = {
  deletingIds: string[];
  onDelete?: (item: AiExpenseQueueItem) => void;
  onOpenReview: (itemId: string) => void;
  onReanalyze?: (itemId: string) => void;
  onRegisterItem: (itemId: string) => void;
  onRetry?: (itemId: string) => void;
  onReturnToManualInput?: (item: AiExpenseQueueItem) => void;
  onToggleReadySelection: (itemId: string, checked: boolean) => void;
  registeringIds: string[];
  retryingItemId?: string | null;
  selectedReadyIds: string[];
};

/** section名と件数・説明文を表示する。 */
function QueueSectionHeader({
  description,
  hasMore,
  itemCount,
  label,
}: {
  description?: string;
  hasMore: boolean;
  itemCount: number;
  label: string;
}) {
  return (
    <>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
        <Typography component="h3" variant="subtitle1" sx={{ fontWeight: 700 }}>
          {label}
        </Typography>
        <Chip
          label={hasMore ? `${itemCount}件以上` : `${itemCount}件`}
          size="small"
          variant="outlined"
        />
      </Stack>
      {description && (
        <Typography sx={{ color: "text.secondary" }} variant="body2">
          {description}
        </Typography>
      )}
    </>
  );
}

/** 表示対象のqueue item一覧を描画する。 */
function QueueSectionItems({
  deletingIds,
  items,
  onDelete,
  onOpenReview,
  onReanalyze,
  onRegisterItem,
  onRetry,
  onReturnToManualInput,
  onToggleReadySelection,
  registeringIds,
  retryingItemId,
  selectedReadyIds,
}: QueueSectionItemHandlers & { items: AiExpenseQueueItem[] }) {
  return (
    <Stack spacing={1}>
      {items.map((item) => (
        <QueueItemCard
          isSelected={selectedReadyIds.includes(item.id)}
          item={item}
          isDeleting={deletingIds.includes(item.id)}
          isRegistering={registeringIds.includes(item.id)}
          key={item.id}
          onDelete={onDelete}
          onOpenReview={onOpenReview}
          onRegisterItem={onRegisterItem}
          onRetry={onRetry}
          onReanalyze={onReanalyze}
          isRetrying={retryingItemId === item.id}
          onReturnToManualInput={onReturnToManualInput}
          onToggleReadySelection={onToggleReadySelection}
        />
      ))}
    </Stack>
  );
}

/** 折りたたみ展開または追加読込のbuttonを表示する。 */
function QueueSectionFooterButton({
  hasMore,
  isLoadingMore,
  onLoadMore,
  remainingCount,
  sectionKey,
  setExpanded,
}: {
  hasMore: boolean;
  isLoadingMore: boolean;
  onLoadMore?: () => void;
  remainingCount: number;
  sectionKey: QueueSectionKey;
  setExpanded: (expanded: boolean) => void;
}) {
  if (remainingCount > 0) {
    return (
      <Button onClick={() => setExpanded(true)} type="button" variant="text">
        {sectionKey === "needs_review"
          ? `残り${remainingCount}件を確認`
          : `残り${remainingCount}件を見る`}
      </Button>
    );
  }
  if (!hasMore) return null;
  return (
    <Button disabled={isLoadingMore} onClick={() => onLoadMore?.()} type="button" variant="text">
      さらに読み込む
    </Button>
  );
}

export function QueueSection({
  sectionKey,
  items,
  selectedReadyIds,
  onToggleReadySelection,
  onOpenReview,
  onRegisterItem,
  onRetry,
  onReanalyze,
  retryingItemId,
  onDelete,
  onReturnToManualInput,
  deletingIds,
  registeringIds,
  hasMore = false,
  isLoadingMore = false,
  onLoadMore,
}: {
  sectionKey: QueueSectionKey;
  items: AiExpenseQueueItem[];
  selectedReadyIds: string[];
  onToggleReadySelection: (itemId: string, checked: boolean) => void;
  onOpenReview: (itemId: string) => void;
  onRegisterItem: (itemId: string) => void;
  onRetry?: (itemId: string) => void;
  onReanalyze?: (itemId: string) => void;
  retryingItemId?: string | null;
  onDelete?: (item: AiExpenseQueueItem) => void;
  onReturnToManualInput?: (item: AiExpenseQueueItem) => void;
  deletingIds: string[];
  registeringIds: string[];
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  if (items.length === 0) {
    return null;
  }

  const label = queueSectionLabels[sectionKey];
  const description = queueSectionDescriptions[sectionKey];
  const isCollapsible = sectionKey === "needs_review" || sectionKey === "registered";
  const visibleItems = isCollapsible && !expanded ? items.slice(0, 3) : items;
  const remainingCount = items.length - visibleItems.length;

  return (
    <Box aria-label={label} className={`queue-section queue-section-${sectionKey}`} role="region">
      <Stack spacing={1}>
        <QueueSectionHeader
          description={description}
          hasMore={hasMore}
          itemCount={items.length}
          label={label}
        />
        <QueueSectionItems
          deletingIds={deletingIds}
          items={visibleItems}
          onDelete={onDelete}
          onOpenReview={onOpenReview}
          onReanalyze={onReanalyze}
          onRegisterItem={onRegisterItem}
          onRetry={onRetry}
          onReturnToManualInput={onReturnToManualInput}
          onToggleReadySelection={onToggleReadySelection}
          registeringIds={registeringIds}
          retryingItemId={retryingItemId}
          selectedReadyIds={selectedReadyIds}
        />
        <QueueSectionFooterButton
          hasMore={hasMore}
          isLoadingMore={isLoadingMore}
          onLoadMore={onLoadMore}
          remainingCount={remainingCount}
          sectionKey={sectionKey}
          setExpanded={setExpanded}
        />
      </Stack>
    </Box>
  );
}
