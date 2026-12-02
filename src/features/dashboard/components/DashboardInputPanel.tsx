import { Link } from "react-router-dom";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import TaskAltIcon from "@mui/icons-material/TaskAlt";
import { Box, Button, Paper, Skeleton, Stack, Typography, useMediaQuery } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { AnimatedCounter } from "../../ui";

type DashboardInputPanelProps = {
  count: number;
  isLoading?: boolean;
  status: "draft" | "completed";
  weekStartDate: string;
};

type DashboardInputState = {
  count: number;
  isCompleted: boolean;
  isLoading: boolean;
  primaryHref: string;
  primaryLabel: string;
};

/** 入力パネルの状態に応じた主操作と遷移先を決める。 */
function deriveDashboardInputState({
  count,
  isLoading = false,
  status,
  weekStartDate,
}: DashboardInputPanelProps): DashboardInputState {
  const isCompleted = status === "completed";
  const primaryLabel = isCompleted
    ? "今週のサマリーを見る"
    : count === 0
      ? "支出・収入を入力する"
      : "入力を再開";
  return {
    count,
    isCompleted,
    isLoading,
    primaryHref: isCompleted ? `/weeks/${weekStartDate}` : "/weeks/current/input",
    primaryLabel,
  };
}

/** 入力件数または読み込みplaceholderを表示する。 */
function DashboardInputCount({
  compact,
  count,
  isLoading,
}: {
  compact: boolean;
  count: number;
  isLoading: boolean;
}) {
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
      <TaskAltIcon color="success" sx={{ fontSize: 28 }} />
      {isLoading ? (
        <Skeleton height={compact ? 32 : 40} variant="text" width={compact ? 140 : 160} />
      ) : (
        <Typography sx={{ fontWeight: 700 }} variant={compact ? "h5" : "h4"}>
          <AnimatedCounter value={count} suffix=" 件入力済み" />
        </Typography>
      )}
    </Stack>
  );
}

/** compact幅での入力状況と主操作を表示する。 */
function CompactDashboardInputPanel({ state }: { state: DashboardInputState }) {
  return (
    <Paper
      className="paper-panel dashboard-input-panel dashboard-input-panel--compact"
      elevation={0}
    >
      <Box sx={{ p: 2.5 }}>
        <Stack spacing={2} sx={{ alignItems: "center" }}>
          <DashboardInputCount compact count={state.count} isLoading={state.isLoading} />
          {state.isLoading ? (
            <Skeleton height={44} sx={{ borderRadius: 1 }} variant="rectangular" width="100%" />
          ) : (
            <Button
              component={Link}
              fullWidth
              size="large"
              sx={{ minHeight: 44 }}
              to={state.primaryHref}
              variant="contained"
            >
              {state.primaryLabel}
            </Button>
          )}
        </Stack>
      </Box>
    </Paper>
  );
}

/** desktop幅の主操作と追加入力導線を表示する。 */
function DesktopDashboardInputActions({ state }: { state: DashboardInputState }) {
  if (state.isLoading) {
    return (
      <>
        <Skeleton height={44} sx={{ borderRadius: 1 }} variant="rectangular" width="100%" />
        {!state.isCompleted && (
          <Skeleton height={44} sx={{ borderRadius: 1 }} variant="rectangular" width="100%" />
        )}
      </>
    );
  }
  return (
    <>
      <Button
        component={Link}
        size="large"
        sx={{ minHeight: 44 }}
        to={state.primaryHref}
        variant="contained"
      >
        {state.primaryLabel}
      </Button>
      {!state.isCompleted && state.count > 0 && (
        <>
          <Button
            component={Link}
            size="large"
            startIcon={<EditOutlinedIcon />}
            sx={{ minHeight: 44 }}
            to="/weeks/current/input"
            variant="outlined"
          >
            新しく入力する
          </Button>
          <Typography color="text.secondary" variant="caption">
            これまでの記録を残したまま、今週にさらに記録を追加します
          </Typography>
        </>
      )}
    </>
  );
}

/** desktop幅での今週の入力状況を表示する。 */
function DesktopDashboardInputPanel({ state }: { state: DashboardInputState }) {
  return (
    <Paper className="paper-panel dashboard-input-panel" elevation={0}>
      <Box sx={{ p: 2.5 }}>
        <Stack spacing={2}>
          <Typography component="h2" variant="h6">
            今週の入力
          </Typography>
          <DashboardInputCount compact={false} count={state.count} isLoading={state.isLoading} />
          <Stack spacing={1.5}>
            <DesktopDashboardInputActions state={state} />
          </Stack>
        </Stack>
      </Box>
    </Paper>
  );
}

export function DashboardInputPanel(props: DashboardInputPanelProps) {
  const theme = useTheme();
  const isCompact = !useMediaQuery(theme.breakpoints.up("md"));
  const state = deriveDashboardInputState(props);
  return isCompact ? (
    <CompactDashboardInputPanel state={state} />
  ) : (
    <DesktopDashboardInputPanel state={state} />
  );
}
