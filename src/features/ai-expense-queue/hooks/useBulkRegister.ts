import { api } from "../../../../convex/_generated/api";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation } from "convex/react";
import type { Id } from "../../../../convex/_generated/dataModel";
import { getAiExpenseQueueRegistrationErrorMessage } from "../../../../lib/domain/aiExpenseDrafts/userFacingErrors";

type BulkRegisterState = ReturnType<typeof useBulkRegisterState>;

/** 登録選択・実行中・失敗表示の状態を保持する。 */
function useBulkRegisterState() {
  const previousReadyItemIdsRef = useRef<string[]>([]);
  const [selectedReadyIds, setSelectedReadyIds] = useState<string[]>([]);
  const [registeringIds, setRegisteringIds] = useState<string[]>([]);
  const [registrationError, setRegistrationError] = useState("");
  const [registrationErrorDraftIds, setRegistrationErrorDraftIds] = useState<string[]>([]);
  const [registrationSuccess, setRegistrationSuccess] = useState<{ message: string } | null>(null);
  return {
    previousReadyItemIdsRef,
    registeringIds,
    registrationError,
    registrationErrorDraftIds,
    registrationSuccess,
    selectedReadyIds,
    setRegisteringIds,
    setRegistrationError,
    setRegistrationErrorDraftIds,
    setRegistrationSuccess,
    setSelectedReadyIds,
  };
}

/** 新しくreadyになった項目を選択へ追加し、readyでなくなった選択を外す。 */
function useSyncReadySelection({
  previousReadyItemIdsRef,
  readyItemIds,
  setSelectedReadyIds,
}: {
  previousReadyItemIdsRef: BulkRegisterState["previousReadyItemIdsRef"];
  readyItemIds: string[];
  setSelectedReadyIds: BulkRegisterState["setSelectedReadyIds"];
}) {
  useEffect(() => {
    const previousReadyItemIds = previousReadyItemIdsRef.current;
    setSelectedReadyIds((current) => {
      const retained = current.filter((id) => readyItemIds.includes(id));
      const additions = readyItemIds.filter(
        (id) => !previousReadyItemIds.includes(id) && !retained.includes(id),
      );
      const next = [...retained, ...additions];
      if (next.length === current.length && next.every((id, index) => id === current[index])) {
        return current;
      }
      return next;
    });
    previousReadyItemIdsRef.current = readyItemIds;
  }, [previousReadyItemIdsRef, readyItemIds, setSelectedReadyIds]);
}

/** 選択したready下書きを支出entryへ登録する。 */
function useRegisterReadyDrafts({
  registerReadyDraftsAsExpenseEntries,
  setRegisteringIds,
  setRegistrationError,
  setRegistrationErrorDraftIds,
  setRegistrationSuccess,
  setSelectedReadyIds,
  selectedReadyIds,
}: {
  registerReadyDraftsAsExpenseEntries: (args: {
    draftIds: Id<"aiExpenseDrafts">[];
  }) => Promise<unknown>;
  setRegisteringIds: BulkRegisterState["setRegisteringIds"];
  setRegistrationError: BulkRegisterState["setRegistrationError"];
  setRegistrationErrorDraftIds: BulkRegisterState["setRegistrationErrorDraftIds"];
  setRegistrationSuccess: BulkRegisterState["setRegistrationSuccess"];
  setSelectedReadyIds: BulkRegisterState["setSelectedReadyIds"];
  selectedReadyIds: string[];
}) {
  return async (draftIds = selectedReadyIds) => {
    if (draftIds.length === 0) {
      return;
    }
    setRegistrationError("");
    setRegistrationErrorDraftIds([]);
    setRegistrationSuccess(null);
    setRegisteringIds(draftIds);
    try {
      await registerReadyDraftsAsExpenseEntries({
        draftIds: draftIds as Id<"aiExpenseDrafts">[],
      });
      setSelectedReadyIds((current) => current.filter((id) => !draftIds.includes(id)));
      setRegistrationSuccess({ message: `${draftIds.length}件の下書きを登録しました` });
    } catch (error) {
      console.error("AI expense queue registration failed", error);
      setRegistrationError(getAiExpenseQueueRegistrationErrorMessage());
      setRegistrationErrorDraftIds(draftIds);
    } finally {
      setRegisteringIds([]);
    }
  };
}

/** 個別ready項目の選択状態を切り替える。 */
function createToggleReadySelection(setSelectedReadyIds: BulkRegisterState["setSelectedReadyIds"]) {
  return (itemId: string, checked: boolean) => {
    setSelectedReadyIds((current) => {
      if (checked) {
        return current.includes(itemId) ? current : [...current, itemId];
      }
      return current.filter((id) => id !== itemId);
    });
  };
}

/** 登録できなくなった項目を選択から外す。 */
function createRemoveFromSelection(setSelectedReadyIds: BulkRegisterState["setSelectedReadyIds"]) {
  return (itemId: string) => {
    setSelectedReadyIds((current) => current.filter((id) => id !== itemId));
  };
}

/** 現在readyな項目だけを登録失敗の再試行対象へ残す。 */
function useRetryableRegistrationErrorDraftIds(
  registrationErrorDraftIds: string[],
  readyItemIds: string[],
) {
  // 失敗時のIDは保持したまま、再試行・表示にはその時点で登録できる下書きだけを使う
  return useMemo(
    () => registrationErrorDraftIds.filter((id) => readyItemIds.includes(id)),
    [registrationErrorDraftIds, readyItemIds],
  );
}

export function useBulkRegister({ readyItemIds }: { readyItemIds: string[] }) {
  const state = useBulkRegisterState();
  const registerReadyDraftsAsExpenseEntries = useMutation(
    api.aiExpenseDrafts.mutations.registerReadyDraftsAsExpenseEntries,
  );
  useSyncReadySelection({
    previousReadyItemIdsRef: state.previousReadyItemIdsRef,
    readyItemIds,
    setSelectedReadyIds: state.setSelectedReadyIds,
  });
  const handleRegisterReady = useRegisterReadyDrafts({
    registerReadyDraftsAsExpenseEntries,
    selectedReadyIds: state.selectedReadyIds,
    setRegisteringIds: state.setRegisteringIds,
    setRegistrationError: state.setRegistrationError,
    setRegistrationErrorDraftIds: state.setRegistrationErrorDraftIds,
    setRegistrationSuccess: state.setRegistrationSuccess,
    setSelectedReadyIds: state.setSelectedReadyIds,
  });
  const handleToggleReadySelection = createToggleReadySelection(state.setSelectedReadyIds);
  const removeFromSelection = createRemoveFromSelection(state.setSelectedReadyIds);
  const retryableErrorDraftIds = useRetryableRegistrationErrorDraftIds(
    state.registrationErrorDraftIds,
    readyItemIds,
  );

  return {
    selectedReadyIds: state.selectedReadyIds,
    registeringIds: state.registeringIds,
    registrationError: state.registrationError,
    registrationErrorDraftIds: retryableErrorDraftIds,
    registrationSuccess: state.registrationSuccess,
    clearRegistrationSuccess: () => state.setRegistrationSuccess(null),
    setSelectedReadyIds: state.setSelectedReadyIds,
    setRegisteringIds: state.setRegisteringIds,
    setRegistrationError: state.setRegistrationError,
    handleToggleReadySelection,
    handleRegisterReady,
    removeFromSelection,
  };
}
