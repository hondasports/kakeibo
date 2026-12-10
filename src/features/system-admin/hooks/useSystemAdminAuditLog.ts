import { api } from "../../../../convex/_generated/api";
import { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import type { Id } from "../../../../convex/_generated/dataModel";

// 日付フィルタはJSTの 0:00〜23:59:59.999 を境にする（両端を含む）。
import type {
  SystemAdminAuditAction,
  SystemAdminAuditGroupRelation,
  SystemAdminAuditItem,
} from "../types";

const actionLabels: Record<SystemAdminAuditAction, string> = {
  system_admin_granted: "付与",
  system_admin_revoked: "剥奪",
  system_admin_recovered: "復旧",
  system_admin_bootstrapped: "初期登録",
  system_admin_user_searched: "ユーザー検索",
  system_admin_group_searched: "グループ検索",
  system_admin_user_viewed: "ユーザー詳細",
  system_admin_group_viewed: "グループ詳細",
  system_admin_membership_added: "所属追加",
  system_admin_membership_removed: "所属解除",
  system_admin_membership_transferred: "所属移動",
  system_admin_active_group_set: "active設定",
  system_admin_active_group_cleared: "active解除",
  system_admin_group_deletion_resumed: "削除ジョブ再開",
  system_admin_ownerless_group_recovered: "owner不在復旧",
  system_admin_group_role_changed: "role変更",
  system_admin_group_owner_transferred: "owner付替え",
  system_admin_group_invitation_revoked: "pending招待取消",
  system_admin_service_invitation_created: "システム招待送信",
  system_admin_service_invitation_searched: "システム招待検索",
  system_admin_service_invitation_revoked: "システム招待取消",
  system_admin_service_invitation_resent: "システム招待再送",
  system_admin_notification_setting_changed: "通知設定変更",
};

export const actionOptions: Array<{ value: SystemAdminAuditAction | ""; label: string }> = [
  { value: "", label: "すべての操作" },
  ...Object.entries(actionLabels).map(([value, label]) => ({
    value: value as SystemAdminAuditAction,
    label,
  })),
];

// sourceGroupId / targetGroupId は所属移動だけでなく、role変更・招待取消・
// 所属追加など「そのグループが操作の起点・宛先として記録された」全操作に入る。
export const groupRelationOptions: Array<{
  value: SystemAdminAuditGroupRelation;
  label: string;
}> = [
  { value: "direct", label: "直接操作の対象" },
  { value: "source", label: "操作元（移動元・role変更・招待取消など）" },
  { value: "target", label: "操作先（所属追加・移動先など）" },
];

export function formatAction(action: SystemAdminAuditAction) {
  return actionLabels[action] ?? action;
}

function parseDateBoundary(value: string, endOfDay: boolean) {
  if (!value) return undefined;
  // 日付境界は JST 固定（repository 規約「日付はJST前提」に管理画面も揃える。
  // JST は +09:00 固定で DST なし）。
  const date = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}+09:00`);
  const timestamp = date.getTime();
  return Number.isFinite(timestamp) ? timestamp : undefined;
}

type AppliedFilters = {
  action: SystemAdminAuditAction | "";
  actor: string;
  target: string;
  groupId: string;
  groupRelation: SystemAdminAuditGroupRelation;
  fromDate: string;
  toDate: string;
};

// ConvexのドキュメントIDは Crockford base32（小文字）で 31〜37文字。
// 画面側は「明らかに違う入力を止める」目的で、最終判定はサーバーの v.id() に任せる。
const CONVEX_ID_PATTERN = /^[0-9a-hjkmnp-tv-z]{31,37}$/;
export const isInvalidConvexIdInput = (value: string) =>
  value.trim() !== "" && !CONVEX_ID_PATTERN.test(value.trim());

const emptyFilters: AppliedFilters = {
  action: "",
  actor: "",
  target: "",
  groupId: "",
  groupRelation: "direct",
  fromDate: "",
  toDate: "",
};

type AuditLogFilterInputState = {
  action: SystemAdminAuditAction | "";
  actor: string;
  target: string;
  groupId: string;
  groupRelation: SystemAdminAuditGroupRelation;
  fromDate: string;
  toDate: string;
};

/** 監査ログの確定済み条件があればtrueを返す。 */
function hasAppliedAuditLogFilter(applied: AppliedFilters) {
  return Boolean(
    applied.action ||
    applied.actor.trim() ||
    applied.target.trim() ||
    applied.groupId.trim() ||
    applied.fromDate ||
    applied.toDate,
  );
}

/** 入力中を含めて監査ログの条件があればtrueを返す。 */
function hasAnyAuditLogCondition(input: AuditLogFilterInputState, applied: AppliedFilters) {
  return (
    hasAppliedAuditLogFilter(applied) ||
    Boolean(
      input.action ||
      input.actor.trim() ||
      input.target.trim() ||
      input.groupId.trim() ||
      input.groupRelation !== "direct" ||
      input.fromDate ||
      input.toDate,
    )
  );
}

/** 監査ログの入力条件と確定操作を管理する。 */
function useAuditLogFilterInputs() {
  const [cursor, setCursor] = useState<string | null>(null);
  // 入力中のドラフト。クエリには「絞り込む」を押した時点の内容だけを渡す（打鍵ごとの再取得を防ぐ）。
  const [action, setAction] = useState<SystemAdminAuditAction | "">("");
  const [actor, setActor] = useState("");
  const [target, setTarget] = useState("");
  const [groupId, setGroupId] = useState("");
  const [groupRelation, setGroupRelation] = useState<SystemAdminAuditGroupRelation>("direct");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [applied, setApplied] = useState<AppliedFilters>(emptyFilters);

  // 入力中のドラフトのエラー。開始 > 終了 の間は項目エラーを出し、クエリは確定前の条件のまま。
  const dateRangeInvalid = Boolean(fromDate && toDate && fromDate > toDate);
  const actorInvalid = isInvalidConvexIdInput(actor);
  const targetInvalid = isInvalidConvexIdInput(target);
  const groupIdInvalid = isInvalidConvexIdInput(groupId);

  const applyFilters = () => {
    // 不正なドラフト（逆転した期間・形式外のID）は確定しない。
    if (dateRangeInvalid || actorInvalid || targetInvalid || groupIdInvalid) return;
    setApplied({ action, actor, target, groupId, groupRelation, fromDate, toDate });
    setCursor(null);
  };

  const clearFilters = () => {
    setAction("");
    setActor("");
    setTarget("");
    setGroupId("");
    setGroupRelation("direct");
    setFromDate("");
    setToDate("");
    setApplied(emptyFilters);
    setCursor(null);
  };

  return {
    action,
    actor,
    actorInvalid,
    applied,
    applyFilters,
    clearFilters,
    cursor,
    dateRangeInvalid,
    fromDate,
    groupId,
    groupIdInvalid,
    groupRelation,
    hasCondition: hasAnyAuditLogCondition(
      { action, actor, target, groupId, groupRelation, fromDate, toDate },
      applied,
    ),
    hasFilter: hasAppliedAuditLogFilter(applied),
    setAction,
    setActor,
    setCursor,
    setFromDate,
    setGroupId,
    setGroupRelation,
    setTarget,
    setToDate,
    target,
    targetInvalid,
    toDate,
  };
}

/** 確定済み監査ログ条件をConvexクエリへ変換する。 */
function useAuditLogQuery(applied: AppliedFilters, cursor: string | null) {
  const from = useMemo(() => parseDateBoundary(applied.fromDate, false), [applied.fromDate]);
  const to = useMemo(() => parseDateBoundary(applied.toDate, true), [applied.toDate]);
  // 確定済みの条件が不正ならクエリを止める（applyは不正値を確定しないが保険として残す）。
  const appliedRangeInvalid = Boolean(from !== undefined && to !== undefined && from > to);
  const appliedIdsInvalid =
    isInvalidConvexIdInput(applied.actor) ||
    isInvalidConvexIdInput(applied.target) ||
    isInvalidConvexIdInput(applied.groupId);
  const querySkipped = appliedRangeInvalid || appliedIdsInvalid;

  const logs = useQuery(
    api.systemAdmins.listSystemAdminAuditLogs,
    querySkipped
      ? "skip"
      : {
          paginationOpts: { numItems: 20, cursor },
          action: applied.action || undefined,
          actorUserId: applied.actor.trim() ? (applied.actor.trim() as Id<"users">) : undefined,
          targetUserId: applied.target.trim() ? (applied.target.trim() as Id<"users">) : undefined,
          groupId: applied.groupId.trim() ? (applied.groupId.trim() as Id<"groups">) : undefined,
          groupRelation: applied.groupId.trim() ? applied.groupRelation : undefined,
          from,
          to,
        },
  );
  return { logs };
}

/** 監査ログの絞り込み状態・一覧取得・詳細選択を管理する。 */
export function useSystemAdminAuditLog() {
  const filters = useAuditLogFilterInputs();
  const { logs } = useAuditLogQuery(filters.applied, filters.cursor);
  const [selected, setSelected] = useState<SystemAdminAuditItem | null>(null);

  return {
    ...filters,
    logs,
    selected,
    setSelected,
  };
}
