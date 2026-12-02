import {
  Button,
  Chip,
  FormControl,
  InputLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Typography,
} from "@mui/material";
import { SystemAdminEmptyState } from "../pages/SystemAdminPageFrame";
import type { SystemAdminListItem } from "../types";
import type { useSystemAdminManagement, StatusFilter } from "../hooks/useSystemAdminManagement";
import { formatDateTimeForDisplay } from "../../../utils/date";
import { displayLabel, systemAdminStatusLabels } from "../lib/displayLabels";

type AdminList = NonNullable<ReturnType<typeof useSystemAdminManagement>["list"]>;

type SystemAdminManagementAdminListProps = {
  list: AdminList | undefined;
  statusFilter: StatusFilter;
  onStatusFilterChange: (filter: StatusFilter) => void;
  isSelf: (target: SystemAdminListItem) => boolean;
  onAction: (admin: SystemAdminListItem, action: "revoke" | "regrant") => void;
  onLoadMore: (cursor: string) => void;
};

/** 管理者状態filterの見出しと選択欄を表示する。 */
function AdminListHeader({
  onStatusFilterChange,
  statusFilter,
}: {
  onStatusFilterChange: (filter: StatusFilter) => void;
  statusFilter: StatusFilter;
}) {
  return (
    <Stack
      direction={{ xs: "column", sm: "row" }}
      spacing={2}
      sx={{ alignItems: { sm: "center" } }}
    >
      <Typography component="h3" variant="h5">
        管理者一覧
      </Typography>
      <FormControl size="small" sx={{ minWidth: 150 }}>
        <InputLabel id="system-admin-status-label">状態</InputLabel>
        <Select
          label="状態"
          labelId="system-admin-status-label"
          value={statusFilter}
          onChange={(event) => onStatusFilterChange(event.target.value as StatusFilter)}
        >
          <MenuItem value="active">有効</MenuItem>
          <MenuItem value="revoked">剥奪済み</MenuItem>
        </Select>
      </FormControl>
    </Stack>
  );
}

/** 読込中または0件の管理者一覧状態を表示する。 */
function AdminListState({
  list,
  statusFilter,
}: {
  list: AdminList | undefined;
  statusFilter: StatusFilter;
}) {
  return (
    <>
      {list === undefined ? (
        <Typography aria-live="polite" role="status">
          管理者一覧を読み込んでいます…
        </Typography>
      ) : null}
      {list && list.page.length === 0 ? (
        <SystemAdminEmptyState message={`${statusLabel[statusFilter]} の管理者はいません。`} />
      ) : null}
    </>
  );
}

/** 管理者状態に応じた剥奪/再付与buttonを表示する。 */
function AdminActionButton({
  admin,
  hasAnotherActiveAdmin,
  onAction,
  self,
}: {
  admin: SystemAdminListItem;
  hasAnotherActiveAdmin: boolean;
  onAction: SystemAdminManagementAdminListProps["onAction"];
  self: boolean;
}) {
  return admin.status === "active" ? (
    <Button
      color="error"
      disabled={self || !hasAnotherActiveAdmin}
      onClick={() => onAction(admin, "revoke")}
      size="small"
      variant="outlined"
    >
      剥奪
    </Button>
  ) : (
    <Button onClick={() => onAction(admin, "regrant")} size="small" variant="outlined">
      再付与
    </Button>
  );
}

/** 剥奪できない理由の補足文言を表示する。 */
function AdminRevokeRestrictionNote({
  admin,
  hasAnotherActiveAdmin,
  self,
}: {
  admin: SystemAdminListItem;
  hasAnotherActiveAdmin: boolean;
  self: boolean;
}) {
  return (
    <>
      {self ? (
        <Typography color="text.secondary" variant="caption">
          自分自身は剥奪できません。
        </Typography>
      ) : null}
      {!self && admin.status === "active" && !hasAnotherActiveAdmin ? (
        <Typography color="text.secondary" variant="caption">
          最後の有効な管理者のため剥奪できません。
        </Typography>
      ) : null}
    </>
  );
}

/** 管理者1件の状態・操作・補足を表示する。 */
function AdminListItemCard({
  admin,
  hasAnotherActiveAdmin,
  onAction,
  self,
}: {
  admin: SystemAdminListItem;
  hasAnotherActiveAdmin: boolean;
  onAction: SystemAdminManagementAdminListProps["onAction"];
  self: boolean;
}) {
  return (
    <Paper sx={{ p: 2 }} variant="outlined">
      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={1}
        sx={{ justifyContent: "space-between" }}
      >
        <BoxText item={admin} />
        <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
          <Chip
            color={admin.status === "active" ? "success" : "default"}
            label={displayLabel(systemAdminStatusLabels, admin.status)}
            size="small"
          />
          <AdminActionButton
            admin={admin}
            hasAnotherActiveAdmin={hasAnotherActiveAdmin}
            onAction={onAction}
            self={self}
          />
        </Stack>
      </Stack>
      <AdminRevokeRestrictionNote
        admin={admin}
        hasAnotherActiveAdmin={hasAnotherActiveAdmin}
        self={self}
      />
    </Paper>
  );
}

/** 管理者一覧と次ページ読込を表示する。 */
function AdminListItems({
  isSelf,
  list,
  onAction,
  onLoadMore,
}: {
  isSelf: (target: SystemAdminListItem) => boolean;
  list: AdminList;
  onAction: SystemAdminManagementAdminListProps["onAction"];
  onLoadMore: (cursor: string) => void;
}) {
  return (
    <Stack spacing={1}>
      {list.page.map((item) => {
        const admin = item as SystemAdminListItem & { isSelf?: boolean };
        const self = Boolean(admin.isSelf) || isSelf(admin);
        const hasAnotherActiveAdmin = list.hasAnotherActiveAdmin ?? false;
        return (
          <AdminListItemCard
            admin={admin}
            hasAnotherActiveAdmin={hasAnotherActiveAdmin}
            key={admin.id}
            onAction={onAction}
            self={self}
          />
        );
      })}
      {!list.isDone ? (
        <Button onClick={() => onLoadMore(list.continueCursor)}>次のページ</Button>
      ) : null}
    </Stack>
  );
}

export function SystemAdminManagementAdminList({
  list,
  statusFilter,
  onStatusFilterChange,
  isSelf,
  onAction,
  onLoadMore,
}: SystemAdminManagementAdminListProps) {
  return (
    <>
      <AdminListHeader onStatusFilterChange={onStatusFilterChange} statusFilter={statusFilter} />
      <AdminListState list={list} statusFilter={statusFilter} />
      {list && list.page.length > 0 ? (
        <AdminListItems isSelf={isSelf} list={list} onAction={onAction} onLoadMore={onLoadMore} />
      ) : null}
    </>
  );
}

const statusLabel: Record<StatusFilter, string> = { active: "有効", revoked: "剥奪済み" };

function BoxText({ item }: { item: SystemAdminListItem }) {
  return (
    <Stack spacing={0.25}>
      <Typography component="h4" variant="h6">
        {item.displayName}
      </Typography>
      <Typography color="text.secondary" variant="body2">
        {item.email ?? "メールアドレス未登録"}
      </Typography>
      <Typography color="text.secondary" sx={{ overflowWrap: "anywhere" }} variant="body2">
        userId: {item.targetUserId}
      </Typography>
      <Typography color="text.secondary" variant="caption">
        付与: {formatDateTimeForDisplay(item.grantedAt)}
      </Typography>
      {item.revokedAt ? (
        <Typography color="text.secondary" variant="caption">
          剥奪: {formatDateTimeForDisplay(item.revokedAt)}
        </Typography>
      ) : null}
    </Stack>
  );
}
