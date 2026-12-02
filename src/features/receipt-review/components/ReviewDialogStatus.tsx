import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import { Box, Chip, Typography } from "@mui/material";
import type { resolveReviewFooterStatus } from "./reviewDialogActionsModel";

/** レビュー保存フッターの状態文言とcompact chipを表示する。 */
export function ReviewDialogStatus({
  status,
  recommendationCount,
}: {
  status: ReturnType<typeof resolveReviewFooterStatus>;
  recommendationCount: number;
}) {
  if (!status.showStatus)
    return <Box sx={{ minHeight: 28, display: "flex", alignItems: "center" }} />;
  return (
    <Box sx={{ minHeight: 28, display: "flex", alignItems: "center" }}>
      <Typography
        role={status.announcesStatus ? "status" : undefined}
        variant="body2"
        color={status.statusColor}
        sx={{ display: { xs: "none", sm: "block" } }}
      >
        {status.statusText}
      </Typography>
      <Chip
        size="small"
        variant="outlined"
        color={status.fixCount > 0 ? "error" : recommendationCount > 0 ? "warning" : "success"}
        icon={status.fixCount === 0 && recommendationCount === 0 ? <CheckCircleIcon /> : undefined}
        label={status.compactStatus}
        sx={{ display: { xs: "inline-flex", sm: "none" } }}
      />
    </Box>
  );
}
