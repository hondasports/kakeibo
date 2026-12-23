import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth, useUser } from "@clerk/react";
import { getClerkUserFriendlyDisplayName, getConvexErrorMessage } from "../../auth";
import { getMemberPrimaryLabel, isCurrentUserMember } from "../utils/groupMemberDisplay";
import { useGroupSettings } from "../components/GroupSettingsProvider";
import type { PendingMember } from "../components/dangerZone/types";
import type { Id } from "../../../../convex/_generated/dataModel";

type GroupSettings = ReturnType<typeof useGroupSettings>;

/** 危険操作の進行中表示・エラー・完了通知を更新するsetter群。 */
type DangerZoneFeedback = {
  setSavingTarget: (value: string | null) => void;
  setError: (value: string) => void;
  setSnackbar: (value: string) => void;
};

/** 危険操作を実行し、進行中フラグ・エラー・成功時の後処理を更新する。 */
async function runDangerZoneOperation<T>({
  feedback,
  savingTarget,
  operation,
  onSuccess,
  errorFallbackMessage,
}: {
  feedback: DangerZoneFeedback;
  savingTarget: string;
  operation: () => Promise<T>;
  onSuccess: (result: T) => void;
  errorFallbackMessage: string;
}) {
  feedback.setSavingTarget(savingTarget);
  feedback.setError("");
  try {
    const result = await operation();
    onSuccess(result);
  } catch (caughtError) {
    feedback.setError(getConvexErrorMessage(caughtError, errorFallbackMessage));
  } finally {
    feedback.setSavingTarget(null);
  }
}

/** メンバー除外の確認状態と確定処理を管理する。 */
function useMemberRemoval({
  removeMember,
  feedback,
}: {
  removeMember: GroupSettings["removeMember"];
  feedback: DangerZoneFeedback;
}) {
  const [pendingRemoveMember, setPendingRemoveMember] = useState<PendingMember | null>(null);

  const handleConfirmRemoveMember = async () => {
    if (!pendingRemoveMember) return;
    await runDangerZoneOperation({
      feedback,
      savingTarget: pendingRemoveMember.userId,
      operation: () => removeMember({ targetUserId: pendingRemoveMember.userId }),
      onSuccess: () => {
        setPendingRemoveMember(null);
        feedback.setSnackbar("メンバーをグループから外しました");
      },
      errorFallbackMessage: "メンバーをグループから外せませんでした。",
    });
  };

  return { pendingRemoveMember, setPendingRemoveMember, handleConfirmRemoveMember };
}

type TransferableMember = {
  userId: string;
} & Parameters<typeof getMemberPrimaryLabel>[0];

/** オーナー権限譲渡の対象選択・確認状態と確定処理を管理する。 */
function useOwnershipTransfer({
  transferGroupOwnership,
  transferableMembers,
  feedback,
}: {
  transferGroupOwnership: GroupSettings["transferGroupOwnership"];
  transferableMembers: TransferableMember[];
  feedback: DangerZoneFeedback;
}) {
  const [pendingOwnershipTransfer, setPendingOwnershipTransfer] = useState<PendingMember | null>(
    null,
  );
  const [transferTargetUserId, setTransferTargetUserId] = useState("");

  const handleRequestOwnershipTransfer = () => {
    const member = transferableMembers.find((item) => item.userId === transferTargetUserId);
    if (!member) {
      feedback.setError("譲渡先のメンバーを選択してください。");
      return;
    }
    setPendingOwnershipTransfer({
      userId: member.userId,
      displayLabel: getMemberPrimaryLabel(member, null),
    });
  };

  const handleConfirmOwnershipTransfer = async () => {
    if (!pendingOwnershipTransfer) return;
    await runDangerZoneOperation({
      feedback,
      savingTarget: pendingOwnershipTransfer.userId,
      operation: () => transferGroupOwnership({ targetUserId: pendingOwnershipTransfer.userId }),
      onSuccess: () => {
        setPendingOwnershipTransfer(null);
        setTransferTargetUserId("");
        feedback.setSnackbar("オーナー権限を譲渡しました");
      },
      errorFallbackMessage: "オーナー権限を譲渡できませんでした。",
    });
  };

  return {
    pendingOwnershipTransfer,
    setPendingOwnershipTransfer,
    transferTargetUserId,
    setTransferTargetUserId,
    handleRequestOwnershipTransfer,
    handleConfirmOwnershipTransfer,
  };
}

/**
 * グループ削除の確認状態と削除要求・ステータス画面への遷移を管理する。
 * 確認を開いた時点のグループIDを固定し、確定時にサーバーへ渡して、確認中に別グループへ切り替わった場合の削除を防ぐ。
 */
function useGroupDeletionRequest({
  requestGroupDeletion,
  group,
  savingTarget,
  feedback,
}: {
  requestGroupDeletion: GroupSettings["requestGroupDeletion"];
  group: GroupSettings["group"];
  savingTarget: string | null;
  feedback: DangerZoneFeedback;
}) {
  const navigate = useNavigate();
  const [pendingDeleteGroupId, setPendingDeleteGroupId] = useState<Id<"groups"> | null>(null);
  const [deleteConfirmationName, setDeleteConfirmationName] = useState("");
  // error と分ける。error は owner 向けの欄にしか出ず、メンバーのグループへ切り替わると見えないため。
  const [deletionAborted, setDeletionAborted] = useState(false);

  // 描画中に判定して state を直す。useEffect だと一瞬古いダイアログが見えるため。
  // 削除の実行中は判定しない。成功すると active group が外れて別グループになるため、「切り替わった」と誤判定してしまう。
  if (
    pendingDeleteGroupId !== null &&
    group !== undefined &&
    savingTarget !== "delete-group" &&
    group?._id !== pendingDeleteGroupId
  ) {
    setPendingDeleteGroupId(null);
    setDeleteConfirmationName("");
    if (group !== null) {
      feedback.setError("");
      setDeletionAborted(true);
    }
  }

  const handleRequestDeleteGroup = () => {
    if (!group) return;
    setDeleteConfirmationName("");
    feedback.setError("");
    setDeletionAborted(false);
    setPendingDeleteGroupId(group._id);
  };

  const handleCancelDeleteGroup = () => {
    setPendingDeleteGroupId(null);
    setDeleteConfirmationName("");
  };

  const handleConfirmDeleteGroup = async () => {
    if (pendingDeleteGroupId === null) return;
    await runDangerZoneOperation({
      feedback,
      savingTarget: "delete-group",
      // 確定時点の group ではなく、確認を開いた時点のIDを送る。
      operation: () =>
        requestGroupDeletion({
          confirmationGroupName: deleteConfirmationName,
          expectedGroupId: pendingDeleteGroupId,
        }),
      onSuccess: (jobId) => {
        setPendingDeleteGroupId(null);
        setDeleteConfirmationName("");
        navigate(`/group/delete/status/${jobId}`, { flushSync: true, replace: true });
      },
      errorFallbackMessage: "グループを削除できませんでした。",
    });
  };

  return {
    pendingDeleteGroup: pendingDeleteGroupId !== null,
    deletionAborted,
    dismissDeletionAborted: () => setDeletionAborted(false),
    deleteConfirmationName,
    setDeleteConfirmationName,
    handleRequestDeleteGroup,
    handleCancelDeleteGroup,
    handleConfirmDeleteGroup,
  };
}

export function useGroupDangerZone() {
  const { userId } = useAuth();
  const { user } = useUser();
  const { requestGroupDeletion, group, groups, members, removeMember, transferGroupOwnership } =
    useGroupSettings();

  const [expanded, setExpanded] = useState(false);
  const [savingTarget, setSavingTarget] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [snackbar, setSnackbar] = useState("");
  const feedback: DangerZoneFeedback = { setSavingTarget, setError, setSnackbar };

  const removal = useMemberRemoval({ removeMember, feedback });
  const deletion = useGroupDeletionRequest({
    requestGroupDeletion,
    group,
    savingTarget,
    feedback,
  });

  const removableMembers = members?.filter((member) => member.role === "member") ?? [];
  const transferableMembers = removableMembers.filter(
    (member) => !isCurrentUserMember(member.userId, userId ?? undefined),
  );
  const transfer = useOwnershipTransfer({ transferGroupOwnership, transferableMembers, feedback });

  return {
    group,
    groups,
    members,
    expanded,
    setExpanded,
    savingTarget,
    error,
    snackbar,
    setSnackbar,
    ...removal,
    ...transfer,
    ...deletion,
    removableMembers,
    transferableMembers,
    currentUserDisplayName: getClerkUserFriendlyDisplayName(user),
    isBusy: savingTarget !== null,
  };
}
