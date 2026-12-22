import { Box, Button, Chip, Stack, Typography } from "@mui/material";
import { deletionJobStatusLabels, displayLabel } from "../lib/displayLabels";
import {
  SystemAdminEmptyState,
  SystemAdminLedgerList,
  SystemAdminLedgerRow,
  SystemAdminLedgerRowHeading,
} from "../pages/SystemAdminPageFrame";
import type { useSystemAdminGroupDeletion } from "../hooks/useSystemAdminGroupDeletion";

type GroupDeletionJobListProps = {
  list: NonNullable<ReturnType<typeof useSystemAdminGroupDeletion>["list"]>;
  onSelectJob: (jobId: string) => void;
  onLoadMore: () => void;
};

/** 削除ジョブ1件の状態と再開操作を台帳行で表示する。 */
function GroupDeletionJobRow({
  job,
  onSelectJob,
}: {
  job: GroupDeletionJobListProps["list"]["page"][number];
  onSelectJob: (jobId: string) => void;
}) {
  return (
    <SystemAdminLedgerRow>
      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={1}
        sx={{ justifyContent: "space-between" }}
      >
        <Stack spacing={0.25} sx={{ minWidth: 0 }}>
          <SystemAdminLedgerRowHeading>{job.targetGroupNameSnapshot}</SystemAdminLedgerRowHeading>
          <Typography sx={{ color: "text.secondary", overflowWrap: "anywhere" }} variant="body2">
            groupId: {job.targetGroupIdSnapshot}
          </Typography>
          <Typography sx={{ color: "text.secondary" }} variant="body2">
            実行元: {job.source} / 段階: {job.stage}
          </Typography>
          <Typography sx={{ color: "text.secondary" }} variant="body2">
            試行: {job.attemptCount}/{job.maxAttempts} / 更新:{" "}
            {new Intl.DateTimeFormat("ja-JP").format(job.updatedAt)}
          </Typography>
          {job.lastErrorCategory ? (
            <Typography color="error" variant="body2">
              エラー種別: {job.lastErrorCategory}
            </Typography>
          ) : null}
        </Stack>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexShrink: 0 }}>
          <Chip
            color={
              job.status === "failed" ? "error" : job.status === "completed" ? "default" : "warning"
            }
            label={displayLabel(deletionJobStatusLabels, job.status)}
            size="small"
          />
          {job.status === "failed" ? (
            <Button onClick={() => onSelectJob(job.jobId)} variant="outlined">
              削除ジョブを再開
            </Button>
          ) : null}
        </Stack>
      </Stack>
    </SystemAdminLedgerRow>
  );
}

export function GroupDeletionJobList({ list, onSelectJob, onLoadMore }: GroupDeletionJobListProps) {
  if (list.page.length === 0) {
    return <SystemAdminEmptyState message="該当する削除ジョブはありません。" />;
  }

  return (
    <Box sx={{ mt: 2 }}>
      <SystemAdminLedgerList label="削除ジョブ一覧">
        {list.page.map((job) => (
          <GroupDeletionJobRow job={job} key={job.jobId} onSelectJob={onSelectJob} />
        ))}
      </SystemAdminLedgerList>
      {list.isDone ? (
        <Typography sx={{ color: "text.secondary", mt: 1 }} variant="body2">
          最後のページです
        </Typography>
      ) : (
        <Box sx={{ mt: 1 }}>
          <Button onClick={onLoadMore}>次のページ</Button>
        </Box>
      )}
    </Box>
  );
}
