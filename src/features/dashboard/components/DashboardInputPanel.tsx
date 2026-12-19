import { Link } from "react-router-dom";
import { Box, Button, Skeleton, useMediaQuery } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { designTokens } from "../../../designTokens";
import { focusVisibleOutline } from "../../ui";
import { CURRENT_WEEK_INPUT_PATH } from "../../../../lib/domain/common/appRoutes";

type DashboardInputPanelProps = {
  isLoading?: boolean;
  status: "draft" | "completed";
  weekStartDate: string;
};

type DashboardInputState = {
  isLoading: boolean;
  primaryHref: string;
  primaryLabel: string;
};

/** 週の状態に応じた主操作と遷移先を決める。 */
function deriveDashboardInputState({
  isLoading = false,
  status,
  weekStartDate,
}: DashboardInputPanelProps): DashboardInputState {
  const isCompleted = status === "completed";
  return {
    isLoading,
    primaryHref: isCompleted ? `/weeks/${weekStartDate}` : CURRENT_WEEK_INPUT_PATH,
    primaryLabel: isCompleted ? "今週のサマリーを見る" : "支出・収入を入力する",
  };
}

/** ダッシュボードの主ボタン。入力への導線はこの1つにまとめる。 */
export function DashboardInputPanel(props: DashboardInputPanelProps) {
  const theme = useTheme();
  const isCompact = !useMediaQuery(theme.breakpoints.up("md"));
  const state = deriveDashboardInputState(props);

  return (
    <Box
      className={`dashboard-input-panel${isCompact ? " dashboard-input-panel--compact" : ""}`}
      sx={{ display: "flex", width: "100%" }}
    >
      {state.isLoading ? (
        <Skeleton
          height={designTokens.size.buttonMinHeightSp}
          sx={{ borderRadius: 1 }}
          variant="rectangular"
          width={isCompact ? "100%" : 240}
        />
      ) : (
        <Button
          component={Link}
          fullWidth={isCompact}
          size="large"
          sx={{
            minHeight: designTokens.size.buttonMinHeightSp,
            px: 3,
            "&:focus-visible": focusVisibleOutline,
          }}
          to={state.primaryHref}
          variant="contained"
        >
          {state.primaryLabel}
        </Button>
      )}
    </Box>
  );
}
