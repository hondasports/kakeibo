import { List, Paper, Stack, TextField, Typography } from "@mui/material";
import type { MembershipOperation } from "../../../../lib/domain/systemAdmin/membershipOperation";
import type { MembershipDialogGroup } from "./SystemAdminMembershipChangeDialog";
import type { GroupCandidate, UserDetail } from "../hooks/useSystemAdminUserDetail";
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
  candidateSearch: "idle" | "loading" | "done" | "error";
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
    <Paper sx={{ p: 2 }} variant="outlined">
      <Typography component="h3" variant="h6">
        所属グループ
      </Typography>
      <SelectedMembershipSourceAlert
        onSelectSource={onSelectSource}
        selectedSource={selectedSource}
      />
      <Stack spacing={1} sx={{ mt: 1 }}>
        {detail.memberships.length ? (
          <List disablePadding>
            {detail.memberships.map((membership) => (
              <UserMembershipListItem
                key={membership.groupId}
                membership={membership}
                onRequestOperation={onRequestOperation}
                onSelectSource={onSelectSource}
                selectedSource={selectedSource}
              />
            ))}
          </List>
        ) : (
          <Typography color="text.secondary">所属グループはありません。</Typography>
        )}
        <MembershipsTruncatedAlert detail={detail} />
        <TextField
          label="追加・移動先グループを検索"
          onChange={(event) => onGroupQueryChange(event.target.value)}
          value={groupQuery}
        />
        <GroupCandidateSearchStatus
          candidateSearch={candidateSearch}
          candidates={candidates}
          candidatesTruncated={candidatesTruncated}
          onRetryCandidateSearch={onRetryCandidateSearch}
        />
        {candidates.map((candidate) => (
          <GroupCandidateRow
            candidate={candidate}
            key={candidate.id}
            onRequestOperation={onRequestOperation}
            selectedSource={selectedSource}
          />
        ))}
      </Stack>
    </Paper>
  );
}
