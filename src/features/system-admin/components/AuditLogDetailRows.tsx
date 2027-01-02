import { Typography } from "@mui/material";
import type { SystemAdminAuditItem } from "../types";
import {
  displayLabel,
  membershipStatusLabels,
  systemAdminStatusLabels,
} from "../lib/displayLabels";

/** 移動元ユーザーが記録された監査詳細を表示する。 */
function AuditLogSourceUserRow({ selected }: { selected: SystemAdminAuditItem }) {
  if (!selected.sourceUserId) return null;
  return (
    <>
      <Typography sx={{ overflowWrap: "anywhere" }}>
        移動元ユーザー: {selected.sourceUserDisplayName ?? selected.sourceUserId}
      </Typography>
      {selected.sourceUserDisplayName ? (
        <Typography sx={{ overflowWrap: "anywhere" }}>
          移動元ユーザーのID: {selected.sourceUserId}
        </Typography>
      ) : null}
    </>
  );
}

/** 管理者権限の変更前後を表示する。 */
function AuditLogSystemAdminStatusRow({ selected }: { selected: SystemAdminAuditItem }) {
  if (!selected.previousStatus && !selected.newStatus) return null;
  return (
    <Typography>
      管理者権限:{" "}
      {selected.previousStatus
        ? displayLabel(systemAdminStatusLabels, selected.previousStatus)
        : "-"}{" "}
      → {selected.newStatus ? displayLabel(systemAdminStatusLabels, selected.newStatus) : "-"}
    </Typography>
  );
}

/** 移動元・移動先グループを表示する。 */
function AuditLogGroupMoveRow({ selected }: { selected: SystemAdminAuditItem }) {
  if (!selected.sourceGroupId && !selected.targetGroupId) return null;
  return (
    <Typography sx={{ overflowWrap: "anywhere" }}>
      グループ（移動元 → 移動先）:{" "}
      {selected.sourceGroupNameSnapshot ?? selected.sourceGroupId ?? "-"} →{" "}
      {selected.targetGroupNameSnapshot ?? selected.targetGroupId ?? "-"}
    </Typography>
  );
}

/** activeグループの変更前後を表示する。 */
function AuditLogActiveGroupRow({ selected }: { selected: SystemAdminAuditItem }) {
  if (selected.beforeActiveGroupId === undefined && selected.afterActiveGroupId === undefined) {
    return null;
  }
  return (
    <Typography sx={{ overflowWrap: "anywhere" }}>
      activeグループ: {selected.beforeActiveGroupId ?? "未選択"} →{" "}
      {selected.afterActiveGroupId ?? "未選択"}
    </Typography>
  );
}

/** 所属状態の変更前後を表示する。 */
function AuditLogMembershipStatusRow({ selected }: { selected: SystemAdminAuditItem }) {
  if (
    selected.beforeMembershipStatus === undefined &&
    selected.afterMembershipStatus === undefined
  ) {
    return null;
  }
  return (
    <Typography>
      所属状態:{" "}
      {selected.beforeMembershipStatus
        ? displayLabel(membershipStatusLabels, selected.beforeMembershipStatus)
        : "未所属"}{" "}
      →{" "}
      {selected.afterMembershipStatus
        ? displayLabel(membershipStatusLabels, selected.afterMembershipStatus)
        : "未所属"}
    </Typography>
  );
}

/** owner数の変更前後を表示する。 */
function AuditLogOwnerCountRow({ selected }: { selected: SystemAdminAuditItem }) {
  if (selected.beforeOwnerCount === undefined && selected.afterOwnerCount === undefined) {
    return null;
  }
  return (
    <Typography>
      owner数: {selected.beforeOwnerCount ?? "-"} → {selected.afterOwnerCount ?? "-"}
    </Typography>
  );
}

/** 通知設定の変更前後を表示する。 */
function AuditLogNotificationSettingRow({ selected }: { selected: SystemAdminAuditItem }) {
  if (
    selected.beforeNotificationEnabled === undefined &&
    selected.afterNotificationEnabled === undefined
  ) {
    return null;
  }
  return (
    <Typography>
      通知設定: {selected.beforeNotificationEnabled ? "ON" : "OFF"} →{" "}
      {selected.afterNotificationEnabled ? "ON" : "OFF"}
    </Typography>
  );
}

/** 検索件数・理由・表示制約の補足を表示する。 */
function AuditLogSupplementalRows({ selected }: { selected: SystemAdminAuditItem }) {
  return (
    <>
      {selected.resultCount !== undefined ? (
        <Typography>検索結果の件数: {selected.resultCount}</Typography>
      ) : null}
      {selected.reason ? (
        <Typography sx={{ overflowWrap: "anywhere" }}>理由: {selected.reason}</Typography>
      ) : null}
      <Typography sx={{ color: "text.secondary" }} variant="caption">
        検索語の中身・token・secret・家計データは表示しません。
      </Typography>
    </>
  );
}

/** 条件付きの監査詳細項目を表示する。 */
export function AuditLogConditionalDetailRows({ selected }: { selected: SystemAdminAuditItem }) {
  return (
    <>
      <AuditLogSourceUserRow selected={selected} />
      <AuditLogSystemAdminStatusRow selected={selected} />
      <AuditLogGroupMoveRow selected={selected} />
      <AuditLogActiveGroupRow selected={selected} />
      <AuditLogMembershipStatusRow selected={selected} />
      <AuditLogOwnerCountRow selected={selected} />
      <AuditLogNotificationSettingRow selected={selected} />
      <AuditLogSupplementalRows selected={selected} />
    </>
  );
}
