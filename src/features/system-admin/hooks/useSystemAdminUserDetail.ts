import {
  useSystemAdminGroupCandidates,
  type GroupCandidate,
} from "./useSystemAdminGroupCandidates";
import { useSystemAdminMembershipOperationDialog } from "./useSystemAdminMembershipOperationDialog";
import { useSystemAdminUserDetailData, type UserDetail } from "./useSystemAdminUserDetailData";

export type { GroupCandidate, UserDetail };

/** システム管理のユーザー詳細・グループ候補・所属操作を束ねる。 */
export function useSystemAdminUserDetail(userId: string | undefined) {
  const { detail, error, load } = useSystemAdminUserDetailData(userId);
  const candidates = useSystemAdminGroupCandidates();
  const operation = useSystemAdminMembershipOperationDialog({ detail, load });
  return { detail, error, load, ...candidates, ...operation };
}
