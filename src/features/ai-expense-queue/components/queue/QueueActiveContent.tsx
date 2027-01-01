import { useId } from "react";
import {
  Alert,
  Button,
  Collapse,
  Divider,
  Stack,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import DeleteIcon from "@mui/icons-material/Delete";
import type { QueueContentProps } from "./queueContentTypes";
import { getQueueContentSummary } from "../../../../../lib/domain/aiExpenseDrafts/queue";
import { getActiveQueueItemCount } from "../../utils/queueContent";
import { QueueStatusHeader } from "./QueueStatusHeader";
import { QueueReadyRegisterPanel } from "./QueueReadyRegisterPanel";
import { QueueActiveSections } from "./QueueActiveSections";
import { SaveFeedbackLine } from "../../../ui";

const noopAsync = async () => {};

export function QueueActiveContent({
  clearableCount,
  deletingIds,
  groupedItems,
  queueDetailsOpen,
  readyItems,
  sessionBatchSummaries,
  unbatchedReadyItems,
  registeringIds,
  registrationError,
  registrationErrorDraftIds,
  registrationSuccess,
  reviewSaveFeedback,
  selectedReadyIds,
  onClearOpenQueue,
  onClearRegistrationSuccess,
  onClearReviewSaveFeedback,
  onDeleteQueueItem,
  onOpenReview,
  onRegisterReady,
  onRetry,
  onReanalyze = noopAsync,
  retryingItemId = null,
  onToggleReadySelection,
  onToggleQueueDetails,
}: QueueContentProps) {
  const theme = useTheme();
  const isPc = useMediaQuery(theme.breakpoints.up("md"), { noSsr: true });
  const queueDetailsId = useId();
  const activeItemCount = getActiveQueueItemCount(groupedItems);
  const queueDetailsCollapsible = !isPc && activeItemCount > 0;
  const queueDetailsCollapsed = queueDetailsCollapsible && !queueDetailsOpen;
  const { firstReviewItem, prioritizedReviewItems } = getQueueContentSummary({
    groupedItems,
    readyItems,
    selectedReadyIds,
  });

  return (
    <Stack className="queue-content queue-content-active" spacing={2}>
      {registrationError && (
        <Alert
          action={
            registrationErrorDraftIds.length > 0 ? (
              <Button
                disabled={registeringIds.length > 0}
                onClick={() => void onRegisterReady(registrationErrorDraftIds)}
                size="small"
                type="button"
              >
                再試行
              </Button>
            ) : undefined
          }
          aria-live="assertive"
          severity="error"
          variant="outlined"
        >
          {registrationError}
          {registrationErrorDraftIds.length > 0 && (
            <Typography component="span" sx={{ display: "block" }} variant="body2">
              下書きは残っています。もう一度登録をお試しください。
            </Typography>
          )}
        </Alert>
      )}

      <QueueStatusHeader
        firstReviewItem={firstReviewItem}
        groupedItems={groupedItems}
        queueDetailsCollapsed={queueDetailsCollapsed}
        queueDetailsCollapsible={queueDetailsCollapsible}
        queueDetailsId={queueDetailsId}
        onOpenReview={onOpenReview}
        onToggleQueueDetails={onToggleQueueDetails}
      />

      {registrationSuccess && (
        <SaveFeedbackLine
          autoHideDuration={4000}
          message={registrationSuccess.message}
          onClose={onClearRegistrationSuccess ?? (() => {})}
          resetKey={registrationSuccess}
          severity="success"
        />
      )}

      {reviewSaveFeedback && (
        <SaveFeedbackLine
          autoHideDuration={reviewSaveFeedback.severity === "success" ? 4000 : undefined}
          message={reviewSaveFeedback.message}
          onClose={onClearReviewSaveFeedback ?? (() => {})}
          resetKey={reviewSaveFeedback}
          severity={reviewSaveFeedback.severity}
        />
      )}

      <Collapse id={queueDetailsId} in={!queueDetailsCollapsed}>
        <Stack spacing={2}>
          {clearableCount > 0 && (
            <Button
              color="error"
              disabled={deletingIds.length > 0}
              onClick={() => void onClearOpenQueue()}
              startIcon={<DeleteIcon />}
              type="button"
              variant="outlined"
              sx={{ alignSelf: { xs: "stretch", md: "flex-start" } }}
            >
              未登録の画像をクリア（{clearableCount}件）
            </Button>
          )}

          <QueueReadyRegisterPanel
            batchSummary={undefined}
            readyItems={unbatchedReadyItems}
            selectedReadyIds={selectedReadyIds}
            registeringIds={registeringIds}
            onRegisterReady={onRegisterReady}
          />
          {sessionBatchSummaries.map((batchSummary) => (
            <QueueReadyRegisterPanel
              batchSummary={batchSummary}
              key={batchSummary.batchId}
              readyItems={batchSummary.readyItems}
              selectedReadyIds={selectedReadyIds}
              registeringIds={registeringIds}
              onRegisterReady={onRegisterReady}
            />
          ))}

          <Divider />

          <QueueActiveSections
            deletingIds={deletingIds}
            groupedItems={groupedItems}
            onDeleteQueueItem={onDeleteQueueItem}
            onOpenReview={onOpenReview}
            onRegisterReady={onRegisterReady}
            onRetry={onRetry}
            onReanalyze={onReanalyze}
            retryingItemId={retryingItemId}
            onToggleReadySelection={onToggleReadySelection}
            prioritizedReviewItems={prioritizedReviewItems}
            registeringIds={registeringIds}
            selectedReadyIds={selectedReadyIds}
          />
        </Stack>
      </Collapse>
    </Stack>
  );
}
