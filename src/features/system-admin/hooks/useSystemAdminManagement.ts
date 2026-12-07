import { api } from "../../../../convex/_generated/api";
import { useState } from "react";
import { useAction, useQuery } from "convex/react";
import {
  getSystemAdminWriteErrorMessage,
  isSystemAdminReverificationHint,
  SYSTEM_ADMIN_REVERIFICATION_GUIDANCE,
  useSystemAdminReverifiedAction,
} from "./useSystemAdminReverifiedAction";
import type { SystemAdminAction } from "../components/SystemAdminActionDialog";
import type { SystemAdminListItem, SystemAdminStatus, UserSearchItem } from "../types";
import type { UserSearchType } from "../../../../lib/domain/systemAdmin/searchQuery";

export type StatusFilter = SystemAdminStatus;

/** 管理者一覧の状態フィルタとページングを管理する。 */
function useSystemAdminListState() {
  const [statusFilter, setStatusFilterState] = useState<StatusFilter>("active");
  const [cursor, setCursor] = useState<string | null>(null);
  const list = useQuery(api.systemAdmins.listSystemAdmins, {
    paginationOpts: { numItems: 20, cursor },
    status: statusFilter,
  });
  const setStatusFilter = (value: StatusFilter) => {
    setStatusFilterState(value);
    setCursor(null);
  };
  return { cursor, list, setCursor, setStatusFilter, statusFilter };
}

/** 管理者追加候補のユーザー検索状態を管理する。 */
function useSystemAdminCandidateSearch() {
  const [searchType, setSearchType] = useState<UserSearchType>("displayName");
  const [searchQuery, setSearchQuery] = useState("");
  const [candidates, setCandidates] = useState<UserSearchItem[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const [candidatesTruncated, setCandidatesTruncated] = useState(false);
  const searchUsers = useAction(api.systemAdminSearch.searchUsers);

  const runSearch = async () => {
    const query = searchQuery.trim();
    setSearching(true);
    setSearchError(false);
    setCandidates([]);
    setHasSearched(true);
    try {
      const result = await searchUsers({
        queryType: searchType,
        query,
        paginationOpts: { numItems: 10, cursor: null },
      });
      setCandidates(result.page as UserSearchItem[]);
      setCandidatesTruncated(result.isDone === false);
    } catch {
      setSearchError(true);
      setCandidates([]);
    } finally {
      setSearching(false);
    }
  };

  return {
    candidates,
    candidatesTruncated,
    hasSearched,
    runSearch,
    searchError,
    searching,
    searchQuery,
    searchType,
    setCandidates,
    setSearchQuery,
    setSearchType,
  };
}

/** 対象ユーザーへの付与・剥奪操作を実行する。 */
function useSystemAdminTargetActions({ clearCandidates }: { clearCandidates: () => void }) {
  const [selectedTarget, setSelectedTarget] = useState<SystemAdminListItem | UserSearchItem | null>(
    null,
  );
  const [pendingAction, setPendingAction] = useState<SystemAdminAction | null>(null);
  const [mutationError, setMutationError] = useState("");
  const [saving, setSaving] = useState(false);
  const [snackbar, setSnackbar] = useState("");
  const grant = useSystemAdminReverifiedAction(api.systemAdminWriteActions.grantSystemAdmin);
  const revoke = useSystemAdminReverifiedAction(api.systemAdminWriteActions.revokeSystemAdmin);

  const openAction = (target: SystemAdminListItem | UserSearchItem, action: SystemAdminAction) => {
    setMutationError("");
    setSelectedTarget(target);
    setPendingAction(action);
  };

  const executeAction = async (reason: string) => {
    if (!selectedTarget || !pendingAction) return;
    setSaving(true);
    setMutationError("");
    try {
      const targetUserId =
        "targetUserId" in selectedTarget ? selectedTarget.targetUserId : selectedTarget.id;
      const result: unknown =
        pendingAction === "revoke"
          ? await revoke({ targetUserId: targetUserId as never, reason })
          : await grant({ targetUserId: targetUserId as never, reason });
      if (isSystemAdminReverificationHint(result)) {
        setMutationError(SYSTEM_ADMIN_REVERIFICATION_GUIDANCE);
        return;
      }
      setPendingAction(null);
      setSelectedTarget(null);
      setSnackbar(
        `${selectedTarget.displayName} を${pendingAction === "revoke" ? "剥奪" : pendingAction === "regrant" ? "再付与" : "付与"}しました（監査ログに記録済み）`,
      );
      clearCandidates();
    } catch (error) {
      setMutationError(getSystemAdminWriteErrorMessage(error, "操作に失敗しました"));
    } finally {
      setSaving(false);
    }
  };

  return {
    executeAction,
    mutationError,
    openAction,
    pendingAction,
    saving,
    selectedTarget,
    setPendingAction,
    setSelectedTarget,
    setSnackbar,
    snackbar,
  };
}

/** システム管理者管理画面の検索・一覧・操作状態をまとめる。 */
export function useSystemAdminManagement() {
  const context = useQuery(api.systemAdmins.getMySystemAdminContext, {});
  const listState = useSystemAdminListState();
  const searchState = useSystemAdminCandidateSearch();
  const actionState = useSystemAdminTargetActions({
    clearCandidates: () => searchState.setCandidates([]),
  });
  const environment = context?.environment ?? "development";

  const isSelf = (target: SystemAdminListItem | UserSearchItem): boolean =>
    ("isSelf" in target && Boolean(target.isSelf)) ||
    Boolean(
      context?.status === "active" &&
      context.userId === ("targetUserId" in target ? target.targetUserId : target.id),
    );

  return {
    ...listState,
    ...searchState,
    ...actionState,
    isSelf,
    environment,
  };
}
