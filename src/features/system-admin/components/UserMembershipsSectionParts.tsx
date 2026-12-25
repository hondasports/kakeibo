import { Alert, Box, Button, Stack, Typography } from "@mui/material";
import { Link } from "react-router-dom";
import { DETAIL_LIST_LIMIT } from "../../../../lib/domain/systemAdmin/searchQuery";
import { formatDateTimeForDisplay } from "../../../utils/date";
import { displayLabel, groupRoleLabels, groupStatusLabels } from "../lib/displayLabels";
import {
  SystemAdminEmptyState,
  SystemAdminLedgerRow,
  SystemAdminLedgerRowHeading,
} from "../pages/SystemAdminPageFrame";
import type { UserMembershipsSectionProps } from "./UserMembershipsSection";

type Props = UserMembershipsSectionProps;
type Detail = Props["detail"];
type Membership = Detail["memberships"][number];
type Candidate = Props["candidates"][number];

/** 移動元グループの選択状態を表示する。 */
export function SelectedMembershipSourceAlert({
  onSelectSource,
  selectedSource,
}: Pick<Props, "onSelectSource" | "selectedSource">) {
  if (!selectedSource) return null;
  return (
    <Alert
      severity="info"
      sx={{ mb: 1 }}
      action={
        <Button color="inherit" onClick={() => onSelectSource(selectedSource)} size="small">
          解除
        </Button>
      }
    >
      移動元: {selectedSource.name}
    </Alert>
  );
}

/** 1件の所属グループと操作を台帳行で表示する。 */
export function UserMembershipListItem({
  membership,
  onRequestOperation,
  onSelectSource,
  selectedSource,
}: {
  membership: Membership;
} & Pick<Props, "onRequestOperation" | "onSelectSource" | "selectedSource">) {
  const source = { id: membership.groupId, name: membership.groupName };
  const isOwner = membership.role === "owner";
  return (
    <SystemAdminLedgerRow>
      <Box data-testid={`system-admin-membership-${membership.groupId}`}>
        <SystemAdminLedgerRowHeading>
          <Box component="span" sx={{ overflowWrap: "anywhere" }}>
            {membership.groupName}
          </Box>
        </SystemAdminLedgerRowHeading>
        <Typography sx={{ color: "text.secondary", overflowWrap: "anywhere" }} variant="body2">
          groupId: {membership.groupId} / {displayLabel(groupRoleLabels, membership.role)}
        </Typography>
        <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1, mt: 0.5 }}>
          <Button
            component={Link}
            size="small"
            to={`/admin/groups/${membership.groupId}`}
            variant="text"
          >
            グループ詳細
          </Button>
          <Button
            disabled={isOwner}
            onClick={() => onRequestOperation("remove", source)}
            size="small"
            title={
              isOwner ? "ownerの解除はグループ詳細からmemberへ変更してから行えます" : undefined
            }
            variant="outlined"
          >
            グループから外す
          </Button>
          <Button
            onClick={() => onRequestOperation("set_active", undefined, source)}
            size="small"
            variant="outlined"
          >
            activeに設定
          </Button>
          <Button
            disabled={isOwner}
            onClick={() => onSelectSource(source)}
            size="small"
            title={isOwner ? "ownerの付替えはグループ詳細から行えます" : undefined}
            variant={selectedSource?.id === source.id ? "contained" : "text"}
          >
            移動元に選択
          </Button>
        </Stack>
        {isOwner ? (
          <Typography sx={{ color: "text.secondary" }} variant="caption">
            ownerの権限変更・付替えはグループ詳細から行えます。
          </Typography>
        ) : null}
      </Box>
    </SystemAdminLedgerRow>
  );
}

/** 所属グループ一覧の表示上限を通知する。 */
export function MembershipsTruncatedAlert({ detail }: { detail: Detail }) {
  if (!detail.membershipsTruncated) return null;
  return (
    <Alert severity="warning" sx={{ mt: 1 }}>
      所属グループは上限{DETAIL_LIST_LIMIT}件まで表示しています（{detail.memberships.length}
      件を表示）。 対象が見つからないときはユーザーの条件を絞ってください。
    </Alert>
  );
}

/** グループ候補検索の状態を表示する。 */
export function GroupCandidateSearchStatus(
  props: Pick<
    Props,
    "candidateSearch" | "candidates" | "candidatesTruncated" | "onRetryCandidateSearch"
  >,
) {
  const { candidateSearch, candidates, candidatesTruncated, onRetryCandidateSearch } = props;
  if (candidateSearch === "loading") {
    return (
      <Typography sx={{ color: "text.secondary", mt: 1 }} variant="body2">
        グループ候補を検索しています…
      </Typography>
    );
  }
  if (candidateSearch === "error") {
    return (
      <Alert
        severity="error"
        sx={{ mt: 1 }}
        action={
          <Button color="inherit" onClick={onRetryCandidateSearch} size="small">
            再試行
          </Button>
        }
        variant="outlined"
      >
        グループ候補を取得できませんでした。
      </Alert>
    );
  }
  if (candidateSearch === "done" && candidates.length === 0) {
    return (
      <Box sx={{ mt: 1 }}>
        <SystemAdminEmptyState
          message={
            candidatesTruncated
              ? "先頭20件に追加先・移動先の候補はありません。検索条件を絞ってください。"
              : "この条件で見つかる追加先・移動先の候補はありません。検索条件を変えてみてください。"
          }
        />
      </Box>
    );
  }
  return null;
}

/** 追加・移動先グループ候補1件を台帳行で表示する。 */
export function GroupCandidateRow({
  candidate,
  onRequestOperation,
  selectedSource,
}: {
  candidate: Candidate;
} & Pick<Props, "onRequestOperation" | "selectedSource">) {
  const target = { id: candidate.id, name: candidate.name, status: candidate.status };
  return (
    <SystemAdminLedgerRow>
      <SystemAdminLedgerRowHeading>
        <Box component="span" sx={{ overflowWrap: "anywhere" }}>
          {candidate.name}
        </Box>
      </SystemAdminLedgerRowHeading>
      <Typography sx={{ color: "text.secondary", overflowWrap: "anywhere" }} variant="body2">
        groupId: {candidate.id}
      </Typography>
      <Typography sx={{ color: "text.secondary" }} variant="caption">
        {displayLabel(groupStatusLabels, candidate.status)} / 登録{" "}
        {formatDateTimeForDisplay(candidate.createdAt)}
      </Typography>
      <Box sx={{ mt: 0.5 }}>
        <Button
          onClick={() =>
            onRequestOperation(selectedSource ? "transfer" : "add", selectedSource, target)
          }
          size="small"
          variant="contained"
        >
          {selectedSource ? "このグループへ移動" : "このグループに追加"}
        </Button>
      </Box>
    </SystemAdminLedgerRow>
  );
}
