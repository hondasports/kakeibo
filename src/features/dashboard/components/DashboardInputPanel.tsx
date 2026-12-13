import { Link } from "react-router-dom";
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
  const primaryLabel = isCompleted ? "今週のサマリーを見る" : "支出・収入を入力する";
  return {
    count,
    isLoading,
    primaryHref: isCompleted ? `/weeks/${weekStartDate}` : "/weeks/current/input",
    primaryLabel,
  };
}

/** 入力件数または読み込みplaceholderを表示する。 */
function DashboardInputCount({ count, isLoading }: { count: number; isLoading: boolean }) {
  return (
    <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
      <TaskAltIcon color="success" sx={{ fontSize: 28 }} />
      {isLoading ? (
        <Skeleton height={40} variant="text" width={160} />
      ) : (
        <Typography sx={{ fontWeight: 700 }} variant="h4">
          <AnimatedCounter value={count} suffix=" 件入力済み" />
        </Typography>
      )}
    </Stack>
  );
}

/** compact幅での主操作を表示する。 */
function CompactDashboardInputPanel({ state }: { state: DashboardInputState }) {
  return (
    <Paper
      className="paper-panel dashboard-input-panel dashboard-input-panel--compact"
      elevation={0}
    >
      <Box sx={{ p: 2.5 }}>
        <Stack spacing={2} sx={{ alignItems: "center" }}>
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

/** desktop幅の主操作を表示する。 */
function DesktopDashboardInputActions({ state }: { state: DashboardInputState }) {
  if (state.isLoading) {
    return <Skeleton height={44} sx={{ borderRadius: 1 }} variant="rectangular" width="100%" />;
  }
  return (
    <Button
      component={Link}
      size="large"
      sx={{ minHeight: 44 }}
      to={state.primaryHref}
      variant="contained"
    >
      {state.primaryLabel}
    </Button>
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
          <DashboardInputCount count={state.count} isLoading={state.isLoading} />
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
