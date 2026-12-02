import { api } from "../../../../convex/_generated/api";
import { Component, type ReactNode } from "react";
import { Alert, Box, Button, Paper, Stack, Typography } from "@mui/material";
import { useQuery } from "convex/react";
import { useNavigate, useParams } from "react-router-dom";
import type { Id } from "../../../../convex/_generated/dataModel";
import {
  GroupDeletionCompletedActions,
  GroupDeletionFailureActions,
  GroupDeletionMissingRequest,
  GroupDeletionProgressNotice,
  GroupDeletionStatusLoading,
} from "./GroupDeletionStatusSections";
import { useGroupDeletionResume } from "./useGroupDeletionResume";

class StatusErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Box className="app-main">
        <Paper className="settings-ledger" elevation={0}>
          <Stack spacing={2.5}>
            <Typography component="h1" variant="h5">
              グループ削除状況を読み込めませんでした
            </Typography>
            <Alert severity="error">通信状態を確認して、もう一度お試しください。</Alert>
            <Button onClick={() => window.location.reload()} variant="outlined">
              再読み込み
            </Button>
          </Stack>
        </Paper>
      </Box>
    );
  }
}

/** 削除状況に対応する見出しを返す。 */
function getGroupDeletionHeading(status: string) {
  if (status === "failed") return "グループの削除を完了できませんでした";
  if (status === "completed") return "グループの完全削除が完了しました";
  if (status === "retry_wait") return "グループの削除を自動再試行しています";
  if (status === "requested") return "グループの削除処理を開始しました";
  return "グループを削除しています";
}

/** 現在の削除状況に対応する操作・説明を表示する。 */
function GroupDeletionStatusBody({
  groups,
  hasGroups,
  retryDeletion,
  retryError,
  retrying,
  status,
  onNavigate,
}: {
  groups: unknown[] | undefined;
  hasGroups: boolean;
  retryDeletion: () => void;
  retryError: string;
  retrying: boolean;
  status: { status: string };
  onNavigate: () => void;
}) {
  if (status.status === "failed") {
    return (
      <GroupDeletionFailureActions
        retryError={retryError}
        retrying={retrying}
        onRetry={retryDeletion}
      />
    );
  }
  if (status.status === "completed") {
    return (
      <GroupDeletionCompletedActions
        groupsLoading={groups === undefined}
        hasGroups={hasGroups}
        onNavigate={onNavigate}
      />
    );
  }
  return <GroupDeletionProgressNotice />;
}

/** グループ削除jobの現在状態と操作を表示する。 */
function GroupDeletionStatusContent() {
  const { jobId: jobIdParam } = useParams();
  const jobId = jobIdParam as Id<"groupDeletionJobs"> | undefined;
  const status = useQuery(api.groups.deletion.getGroupDeletionStatus, jobId ? { jobId } : "skip");
  const groups = useQuery(
    api.groups.queries.listMyGroups,
    !jobId || status === null || status?.status === "completed" ? {} : "skip",
  );
  const navigate = useNavigate();
  const { retryDeletion, retryError, retrying } = useGroupDeletionResume();
  const hasGroups = (groups?.length ?? 0) > 0;
  const navigateToNextGroup = () => navigate(hasGroups ? "/group/select" : "/group/setup");

  if (!jobId || status === null) {
    return (
      <GroupDeletionMissingRequest
        groupsLoading={groups === undefined}
        hasGroups={hasGroups}
        onNavigate={navigateToNextGroup}
      />
    );
  }
  if (status === undefined) {
    return <GroupDeletionStatusLoading />;
  }

  return (
    <Box className="app-main">
      <Paper className="settings-ledger" elevation={0}>
        <Stack aria-live="polite" spacing={2.5}>
          <Typography component="h1" variant="h5">
            {getGroupDeletionHeading(status.status)}
          </Typography>
          <Typography color="text.secondary">対象: {status.groupName}</Typography>
          <GroupDeletionStatusBody
            groups={groups}
            hasGroups={hasGroups}
            retryDeletion={() => void retryDeletion(status.jobId)}
            retryError={retryError}
            retrying={retrying}
            status={status}
            onNavigate={navigateToNextGroup}
          />
        </Stack>
      </Paper>
    </Box>
  );
}

export function GroupDeletionStatusPage() {
  return (
    <StatusErrorBoundary>
      <GroupDeletionStatusContent />
    </StatusErrorBoundary>
  );
}
