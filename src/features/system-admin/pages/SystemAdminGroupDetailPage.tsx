import { useParams } from "react-router-dom";
import { LoadingDetail } from "../components/LoadingDetail";
import { useSystemAdminGroupDetail } from "../hooks/useSystemAdminGroupDetail";
import { SystemAdminGroupDetailContent } from "./SystemAdminGroupDetailContent";
import {
  SystemAdminBackLink,
  SystemAdminEmptyState,
  SystemAdminErrorState,
  SystemAdminPageFrame,
} from "./SystemAdminPageFrame";

export function SystemAdminGroupDetailPage() {
  const { groupId } = useParams();
  const state = useSystemAdminGroupDetail(groupId);
  const { detail, error, load } = state;

  if (error) {
    return (
      <SystemAdminPageFrame title="グループ詳細">
        <SystemAdminErrorState onRetry={() => void load()} />
        <SystemAdminBackLink to="/admin/groups">グループ検索へ戻る</SystemAdminBackLink>
      </SystemAdminPageFrame>
    );
  }

  if (detail === undefined) {
    return (
      <SystemAdminPageFrame title="グループ詳細">
        <LoadingDetail />
      </SystemAdminPageFrame>
    );
  }

  if (detail === null) {
    return (
      <SystemAdminPageFrame title="グループ詳細">
        <SystemAdminEmptyState message="対象グループが見つかりません。" />
        <SystemAdminBackLink to="/admin/groups">グループ検索へ戻る</SystemAdminBackLink>
      </SystemAdminPageFrame>
    );
  }

  return <SystemAdminGroupDetailContent detail={detail} state={state} />;
}
