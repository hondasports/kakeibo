import { Box, Button, IconButton, Stack, Tooltip, Typography } from "@mui/material";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import KeyboardArrowUpIcon from "@mui/icons-material/KeyboardArrowUp";
import { designTokens } from "../../../designTokens";
import type { CategorySettingsRowProps } from "./categorySettingsRowTypes";

/** カテゴリ行の名前・状態・並び替え・編集開始操作を表示する。 */
export function CategorySettingsRowSummary({
  canMoveDown,
  canMoveUp,
  category,
  isEditing,
  moveDisabled,
  onBeginEdit,
  onMove,
}: Pick<
  CategorySettingsRowProps,
  "canMoveDown" | "canMoveUp" | "category" | "isEditing" | "onBeginEdit" | "onMove"
> & { moveDisabled: boolean }) {
  return (
    <Box className="category-settings-summary">
      <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", minWidth: 0 }}>
        <Box
          aria-hidden="true"
          sx={{
            bgcolor: category.color,
            border: `1px solid ${designTokens.color.border.subtle}`,
            borderRadius: "50%",
            flexShrink: 0,
            height: 16,
            width: 16,
          }}
        />
        <Typography sx={{ fontWeight: 700, overflowWrap: "anywhere" }}>{category.name}</Typography>
        {!category.isActive && (
          <Typography
            component="span"
            variant="caption"
            sx={{ color: "text.secondary", flexShrink: 0 }}
          >
            無効
          </Typography>
        )}
      </Stack>
      <Stack direction="row" spacing={0.5} sx={{ alignItems: "center", flexShrink: 0 }}>
        <Tooltip title="上に移動">
          <span>
            <IconButton
              aria-label={`${category.name}を上に移動`}
              disabled={!canMoveUp || moveDisabled}
              onClick={() => onMove(category, "up")}
              size="small"
            >
              <KeyboardArrowUpIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
        <Tooltip title="下に移動">
          <span>
            <IconButton
              aria-label={`${category.name}を下に移動`}
              disabled={!canMoveDown || moveDisabled}
              onClick={() => onMove(category, "down")}
              size="small"
            >
              <KeyboardArrowDownIcon fontSize="small" />
            </IconButton>
          </span>
        </Tooltip>
      </Stack>
      <Button
        aria-controls={`category-editor-${category._id}`}
        aria-expanded={isEditing}
        aria-label={`${category.name}を編集`}
        disabled={isEditing}
        endIcon={<ChevronRightIcon />}
        onClick={() => onBeginEdit(category)}
        size="small"
      >
        編集
      </Button>
    </Box>
  );
}
