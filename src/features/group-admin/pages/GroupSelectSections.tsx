import { Alert, Box, Button, CircularProgress, Paper, Stack, Typography } from "@mui/material";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import { formatGroupRoleLabel, type GroupRole } from "../../../../lib/domain/groups/role";
import { formatDateTimeForDisplay } from "../../../utils/date";

export type SelectableGroup = {
  _id: string;
  name: string;
  role: GroupRole;
  createdAt: number;
  isActive: boolean;
};

/** 現在利用中のグループであることを示す。 */
function ActiveGroupBadge() {
  return (
    <Stack direction="row" spacing={0.5} sx={{ alignItems: "center" }}>
      <CheckCircleIcon color="primary" fontSize="small" />
      <Typography color="primary.main" variant="body2">
        現在のグループ
      </Typography>
    </Stack>
  );
}

/** グループ名・role・作成日時を表示する。 */
function SelectableGroupSummary({ group }: { group: SelectableGroup }) {
  return (
    <Box>
      <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
        <Typography sx={{ fontWeight: 700 }} variant="h6">
          {group.name}
        </Typography>
        {group.isActive ? <ActiveGroupBadge /> : null}
      </Stack>
      <Typography color="text.secondary" variant="body2">
        {formatGroupRoleLabel(group.role)}・作成 {formatDateTimeForDisplay(group.createdAt)}
      </Typography>
    </Box>
  );
}

/** グループ切替ボタンの表示状態を返す。 */
function groupSelectionButtonLabel(group: SelectableGroup, selectingGroupId: string | null) {
  if (group.isActive) return "選択中";
  return selectingGroupId === group._id ? "切り替え中..." : "このグループを使う";
}

/** 1件の所属グループと切替操作を表示する。 */
function SelectableGroupCard({
  group,
  selectingGroupId,
  onSelect,
}: {
  group: SelectableGroup;
  selectingGroupId: string | null;
  onSelect: (groupId: string) => void;
}) {
  return (
    <Paper className="paper-panel" elevation={0}>
      <Box sx={{ p: 2 }}>
        <Stack
          direction={{ xs: "column", sm: "row" }}
          spacing={2}
          sx={{ alignItems: { sm: "center" }, justifyContent: "space-between" }}
        >
          <SelectableGroupSummary group={group} />
          <Button
            disabled={group.isActive || selectingGroupId !== null}
            onClick={() => onSelect(group._id)}
            startIcon={selectingGroupId === group._id ? <CircularProgress size={16} /> : undefined}
            variant={group.isActive ? "outlined" : "contained"}
          >
            {groupSelectionButtonLabel(group, selectingGroupId)}
          </Button>
        </Stack>
      </Box>
    </Paper>
  );
}

/** 所属グループ一覧を表示する。 */
export function SelectableGroupList({
  groups,
  selectingGroupId,
  onSelect,
}: {
  groups: SelectableGroup[];
  selectingGroupId: string | null;
  onSelect: (groupId: string) => void;
}) {
  return (
    <Stack spacing={1.5}>
      {groups.map((group) => (
        <SelectableGroupCard
          key={group._id}
          group={group}
          selectingGroupId={selectingGroupId}
          onSelect={onSelect}
        />
      ))}
    </Stack>
  );
}

/** グループ選択画面の説明を表示する。 */
export function GroupSelectDescription() {
  return (
    <Box>
      <Typography component="h1" variant="h4">
        グループを選択
      </Typography>
      <Typography color="text.secondary">
        複数のグループに所属しています。使いたいグループを選んでください。
      </Typography>
    </Box>
  );
}

/** 新規グループ作成の補足と導線を表示する。 */
export function GroupCreateSection({ onCreate }: { onCreate: () => void }) {
  return (
    <>
      <Alert severity="info" variant="outlined">
        新しいグループを作る場合は、いったん作成後にそのグループがアクティブになります。
      </Alert>
      <Button onClick={onCreate} variant="text">
        新しいグループを作成
      </Button>
    </>
  );
}
