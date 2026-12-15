import { api } from "../../../../convex/_generated/api";
import { Component, type ReactNode } from "react";
import { useQuery } from "convex/react";
import { useNavigate, useParams } from "react-router-dom";
import type { Id } from "../../../../convex/_generated/dataModel";
import {
  GroupDeletionMissingRequest,
  GroupDeletionStatusDetail,
  GroupDeletionStatusLoading,
  GroupDeletionStatusShell,
  GroupDeletionTargetGroup,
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
      <GroupDeletionStatusShell
        description="通信状態を確認して、もう一度お試しください。"
        label="読み込みエラー"
        labelTone="error"
        primaryAction={{ label: "再読み込み", onClick: () => window.location.reload() }}
        title="グループ削除状況を読み込めませんでした"
      />
    );
  }
}

/** 削除状況に対応する状態ラベル・見出し・説明を返す。 */
function getGroupDeletionStatusContent(status: string) {
  if (status === "failed") {
    return {
      description:
        "グループは利用できない状態のままです。削除を再開すると、残りの処理から進みます。",
      label: "失敗",
      labelTone: "error" as const,
      title: "グループの削除を完了できませんでした",
    };
  }
  if (status === "completed") {
    return {
      description: "対象グループのデータは削除されました。",
      label: "完了",
      labelTone: "neutral" as const,
      title: "グループの削除が完了しました",
    };
  }
  if (status === "retry_wait") {
    return {
      description: "一時的な問題のため待機しています。操作は不要です。",
      label: "自動再試行待ち",
      labelTone: "neutral" as const,
      title: "グループの削除を自動で再試行します",
    };
  }
  if (status === "requested") {
    return {
      description: "削除処理を開始します。完了までしばらくお待ちください。",
      label: "受付済み",
      labelTone: "neutral" as const,
      title: "グループの削除を受け付けました",
    };
  }
  return {
    description: "バックグラウンドで削除しています。完了までしばらくお待ちください。",
    label: "削除中",
    labelTone: "neutral" as const,
    title: "グループを削除しています",
  };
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

  const content = getGroupDeletionStatusContent(status.status);
  const primaryAction =
    status.status === "failed"
      ? {
          color: "error" as const,
          disabled: retrying,
          label: retrying ? "再開しています…" : "削除を再開する",
          onClick: () => void retryDeletion(status.jobId),
        }
      : status.status === "completed"
        ? {
            disabled: groups === undefined,
            label: hasGroups ? "グループ選択へ進む" : "新しいグループを作成する",
            onClick: navigateToNextGroup,
          }
        : undefined;

  return (
    <GroupDeletionStatusShell
      description={content.description}
      label={content.label}
      labelTone={content.labelTone}
      live
      primaryAction={primaryAction}
      title={content.title}
    >
      <GroupDeletionTargetGroup groupName={status.groupName} />
      <GroupDeletionStatusDetail retryError={retryError} status={status.status} />
    </GroupDeletionStatusShell>
  );
}

export function GroupDeletionStatusPage() {
  return (
    <StatusErrorBoundary>
      <GroupDeletionStatusContent />
    </StatusErrorBoundary>
  );
}
