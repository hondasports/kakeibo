import ExpandLessIcon from "@mui/icons-material/ExpandLess";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { Box, Button, Typography } from "@mui/material";
import { designTokens } from "../../../designTokens";
import { getMemoLineClampSx, MEMO_COLLAPSED_MAX_LINES } from "../utils/memoExpandableTextUtils";

export const memoTypographySx = {
  whiteSpace: "pre-wrap" as const,
  wordBreak: "break-word" as const,
};

const hiddenMeasureSx = {
  ...memoTypographySx,
  position: "absolute" as const,
  visibility: "hidden" as const,
  pointerEvents: "none" as const,
  top: 0,
  left: 0,
  width: "100%",
  height: "auto",
  maxHeight: "none",
};

type MemoPresentation = {
  color: string;
  displayText: string;
  isItem: boolean;
  textSx:
    | typeof memoTypographySx
    | {
        fontWeight: number;
        overflowWrap: "anywhere";
        whiteSpace: "pre-wrap";
        wordBreak: "break-word";
      };
  variant: "body1" | "caption";
};

/** 隠れた計測用本文を表示する。 */
export function MemoMeasureText({
  measureRef,
  presentation,
}: {
  measureRef: React.RefObject<HTMLSpanElement | null>;
  presentation: MemoPresentation;
}) {
  return (
    <Typography
      ref={measureRef}
      aria-hidden
      color={presentation.color}
      component="span"
      data-testid={presentation.isItem ? "item-expand-measure" : "memo-expand-measure"}
      sx={{ ...hiddenMeasureSx, ...presentation.textSx }}
      variant={presentation.variant}
    >
      {presentation.displayText}
    </Typography>
  );
}

/** 折りたたみ状態を反映した本文を表示する。 */
export function MemoContentText({
  contentId,
  expanded,
  memo,
  needsCollapse,
  presentation,
}: {
  contentId: string;
  expanded: boolean;
  memo: string;
  needsCollapse: boolean;
  presentation: MemoPresentation;
}) {
  return (
    <Typography
      color={presentation.color}
      data-testid={presentation.isItem ? "item-expandable-content" : "memo-expandable-content"}
      title={presentation.isItem ? memo : undefined}
      id={contentId}
      sx={{
        ...presentation.textSx,
        ...(needsCollapse && !expanded ? getMemoLineClampSx(MEMO_COLLAPSED_MAX_LINES) : {}),
      }}
      variant={presentation.variant}
    >
      {presentation.displayText}
    </Typography>
  );
}

/** メモ本文の開閉操作を表示する。 */
export function MemoExpandToggleButton({
  contentId,
  expanded,
  isItem,
  onToggle,
}: {
  contentId: string;
  expanded: boolean;
  isItem: boolean;
  onToggle: () => void;
}) {
  return (
    <Box>
      <Button
        aria-controls={contentId}
        aria-expanded={expanded}
        aria-label={isItem ? (expanded ? "品名を閉じる" : "品名をもっと見る") : undefined}
        color="primary"
        data-testid={isItem ? "item-expand-toggle" : "memo-expand-toggle"}
        endIcon={
          expanded ? <ExpandLessIcon fontSize="small" /> : <ExpandMoreIcon fontSize="small" />
        }
        onClick={onToggle}
        size="small"
        sx={{
          minHeight: { xs: designTokens.size.buttonMinHeightSp, sm: 28 },
          minWidth: 0,
          px: 0,
          textTransform: "none",
        }}
        type="button"
        variant="text"
      >
        {expanded ? "閉じる" : "もっと見る"}
      </Button>
    </Box>
  );
}
