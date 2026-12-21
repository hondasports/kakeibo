import { Box, Button, Stack, Typography } from "@mui/material";
import type { ReactNode } from "react";
import { designTokens } from "../../../designTokens";
import { AnimatedButton, focusVisibleOutlineSx } from "../../ui";
import { stickyBottomBarSx } from "./stickyBottomBarSx";

interface ExpenseFormActionsProps {
  feedback?: ReactNode;
  isMultiMode: boolean;
  isOverExceeded: boolean;
  isSubmitting: boolean;
  isUndoInProgress: boolean;
  onEnterMultiMode: () => void;
}

export function ExpenseFormActions({
  feedback,
  isMultiMode,
  isOverExceeded,
  isSubmitting,
  isUndoInProgress,
  onEnterMultiMode,
}: ExpenseFormActionsProps) {
  const isSaveUnavailable = isSubmitting || isUndoInProgress;
  return (
    <Stack
      direction="row"
      spacing={1.5}
      sx={{
        ...stickyBottomBarSx,
        flexWrap: "wrap",
        justifyContent: "flex-end",
        minWidth: 0,
      }}
    >
      {feedback ? <Box sx={{ flexBasis: "100%", minWidth: 0 }}>{feedback}</Box> : null}
      {!isMultiMode && (
        <Button
          variant="text"
          size="small"
          onClick={onEnterMultiMode}
          aria-label="カテゴリ別の内訳を追加"
          sx={{ minHeight: designTokens.size.buttonMinHeightSp, ...focusVisibleOutlineSx }}
        >
          カテゴリ別の内訳を追加
        </Button>
      )}
      <AnimatedButton
        type="submit"
        variant="contained"
        aria-describedby={isUndoInProgress ? "expense-save-blocked-reason" : undefined}
        disabled={isSaveUnavailable || isOverExceeded}
        loading={isSaveUnavailable}
        sx={focusVisibleOutlineSx}
      >
        保存する
      </AnimatedButton>
      {isUndoInProgress && (
        <Typography
          aria-live="polite"
          color="text.secondary"
          id="expense-save-blocked-reason"
          sx={{ flexBasis: "100%", textAlign: "right" }}
          variant="body2"
        >
          取り消し処理が完了するまで保存できません
        </Typography>
      )}
    </Stack>
  );
}
