import { Box, Button, CircularProgress, Stack, Typography } from "@mui/material";
import { formatGroupRoleLabel, type GroupRole } from "../../../../lib/domain/groups/role";
import { formatDateTimeForDisplay } from "../../../utils/date";

export type SelectableGroup = {
  _id: string;
  name: string;
  role: GroupRole;
  createdAt: number;
  isActive: boolean;
};

/** フォーカス表示は主色の輪郭線で示す（刷新画面共通の表現）。 */
const focusVisibleSx = {
  "&:focus-visible": {
    outline: "2px solid",
    outlineColor: "primary.main",
    outlineOffset: "2px",
  },
} as const;

/** 現在利用中のグループであることを文字で示す。 */
function ActiveGroupLabel() {
  return (
    <Typography component="span" sx={{ color: "primary.main", fontWeight: 700 }} variant="body2">
      利用中
    </Typography>
  );
}

/** グループ名・role・作成日時を表示する。 */
function SelectableGroupSummary({ group }: { group: SelectableGroup }) {
  return (
    <Box sx={{ minWidth: 0 }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: "baseline", flexWrap: "wrap" }}>
        <Typography sx={{ fontWeight: 700 }} variant="h6">
          {group.name}
        </Typography>
        {group.isActive ? <ActiveGroupLabel /> : null}
      </Stack>
      <Typography color="text.secondary" variant="body2">
        {formatGroupRoleLabel(group.role)}・作成 {formatDateTimeForDisplay(group.createdAt)}
      </Typography>
    </Box>
  );
}

/** 1件の所属グループと切替操作を表示する。利用中のグループには操作を出さない。 */
function SelectableGroupRow({
  group,
  selectingGroupId,
  onSelect,
}: {
  group: SelectableGroup;
  selectingGroupId: string | null;
  onSelect: (groupId: string) => void;
}) {
  const isSelecting = selectingGroupId === group._id;
  return (
    <Stack
      direction={{ xs: "column", sm: "row" }}
      spacing={{ xs: 1.5, sm: 2 }}
      sx={{ alignItems: { sm: "center" }, justifyContent: "space-between" }}
    >
      <SelectableGroupSummary group={group} />
      {group.isActive ? null : (
        <Button
          disableRipple
          disabled={selectingGroupId !== null}
          onClick={() => onSelect(group._id)}
          startIcon={isSelecting ? <CircularProgress size={16} /> : undefined}
          sx={{ flexShrink: 0, ...focusVisibleSx }}
          variant="outlined"
        >
          {isSelecting ? "切り替え中..." : "このグループを使う"}
        </Button>
      )}
    </Stack>
  );
}

/** 所属グループ一覧を罫線で区切ったリストで表示する。 */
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
    <Box
      component="ul"
      role="list"
      sx={{
        listStyle: "none",
        m: 0,
        p: 0,
        "& > li + li": {
          borderTop: "1px solid",
          borderColor: "divider",
        },
      }}
    >
      {groups.map((group) => (
        <Box component="li" key={group._id} sx={{ py: 2 }}>
          <SelectableGroupRow
            group={group}
            selectingGroupId={selectingGroupId}
            onSelect={onSelect}
          />
        </Box>
      ))}
    </Box>
  );
}

/** グループ選択画面の説明を表示する。 */
export function GroupSelectDescription() {
  return (
    <Box>
      <Typography component="h1" sx={{ fontWeight: 700 }} variant="h4">
        グループを選択
      </Typography>
      <Typography color="text.secondary">
        家計データはグループ単位で共有されます。一緒に記録する場所を選んでください。
      </Typography>
    </Box>
  );
}

/** 新規グループ作成の補足と導線を表示する。 */
export function GroupCreateSection({ onCreate }: { onCreate: () => void }) {
  return (
    <Box>
      <Typography color="text.secondary" variant="body2">
        新しいグループを作成すると、そのグループが利用中になります。
      </Typography>
      <Button disableRipple onClick={onCreate} sx={focusVisibleSx} variant="text">
        新しいグループを作成
      </Button>
    </Box>
  );
}
