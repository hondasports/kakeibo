import { TextField } from "@mui/material";
import type { MembershipOperation } from "../../../../lib/domain/systemAdmin/membershipOperation";
import type { MembershipDialogGroup } from "./SystemAdminMembershipChangeDialog";
import type { GroupCandidate, UserDetail } from "../hooks/useSystemAdminUserDetail";
import type { SystemAdminGroupCandidateSearchState } from "../hooks/useSystemAdminGroupCandidates";
import {
  SystemAdminEmptyState,
  SystemAdminLedgerList,
  SystemAdminSection,
} from "../pages/SystemAdminPageFrame";
import {
  GroupCandidateRow,
  GroupCandidateSearchStatus,
  MembershipsTruncatedAlert,
  SelectedMembershipSourceAlert,
  UserMembershipListItem,
} from "./UserMembershipsSectionParts";

export type UserMembershipsSectionProps = {
  detail: UserDetail;
  groupQuery: string;
  candidates: GroupCandidate[];
  candidatesTruncated: boolean;
  candidateSearch: SystemAdminGroupCandidateSearchState;
  selectedSource?: MembershipDialogGroup;
  onGroupQueryChange: (query: string) => void;
  onSelectSource: (source: MembershipDialogGroup) => void;
  onRequestOperation: (
    operation: MembershipOperation,
    sourceGroup?: MembershipDialogGroup,
    targetGroup?: MembershipDialogGroup,
  ) => void;
  onRetryCandidateSearch: () => void;
};

/** ユーザーの所属グループと追加・移動先候補を表示する。 */
export function UserMembershipsSection(props: UserMembershipsSectionProps) {
  const {
    detail,
    groupQuery,
    candidates,
    candidatesTruncated,
    candidateSearch,
    selectedSource,
    onGroupQueryChange,
    onSelectSource,
    onRequestOperation,
    onRetryCandidateSearch,
  } = props;
  return (
    <SystemAdminSection title="所属グループ">
      <SelectedMembershipSourceAlert
        onSelectSource={onSelectSource}
        selectedSource={selectedSource}
      />
      {detail.memberships.length ? (
        <SystemAdminLedgerList label="所属グループ一覧">
          {detail.memberships.map((membership) => (
            <UserMembershipListItem
              key={membership.groupId}
              membership={membership}
              onRequestOperation={onRequestOperation}
              onSelectSource={onSelectSource}
              selectedSource={selectedSource}
            />
          ))}
        </SystemAdminLedgerList>
      ) : (
        <SystemAdminEmptyState message="所属グループはありません。" />
      )}
      <MembershipsTruncatedAlert detail={detail} />
      <TextField
        label="追加・移動先グループを検索"
        onChange={(event) => onGroupQueryChange(event.target.value)}
        sx={{ mt: 2 }}
        value={groupQuery}
      />
      <GroupCandidateSearchStatus
        candidateSearch={candidateSearch}
        candidates={candidates}
        candidatesTruncated={candidatesTruncated}
        onRetryCandidateSearch={onRetryCandidateSearch}
      />
      {candidates.length > 0 ? (
        <SystemAdminLedgerList label="追加・移動先グループ候補">
          {candidates.map((candidate) => (
            <GroupCandidateRow
              candidate={candidate}
              key={candidate.id}
              onRequestOperation={onRequestOperation}
              selectedSource={selectedSource}
            />
          ))}
        </SystemAdminLedgerList>
      ) : null}
    </SystemAdminSection>
  );
}
