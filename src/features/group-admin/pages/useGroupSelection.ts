import { api } from "../../../../convex/_generated/api";
import { useState } from "react";
import { useMutation } from "convex/react";
import type { NavigateFunction } from "react-router-dom";

/** グループ切替mutationの実行状態と遷移を管理する。 */
export function useGroupSelection(navigate: NavigateFunction) {
  const setActiveGroup = useMutation(api.groups.mutations.setActiveGroup);
  const [selectingGroupId, setSelectingGroupId] = useState<string | null>(null);
  const [selectError, setSelectError] = useState("");

  const handleSelect = async (groupId: string) => {
    if (selectingGroupId !== null) {
      return;
    }
    setSelectingGroupId(groupId);
    setSelectError("");
    try {
      await setActiveGroup({ groupId: groupId as never });
      navigate("/", { replace: true });
    } catch {
      setSelectError("グループを切り替えできませんでした。もう一度お試しください。");
      setSelectingGroupId(null);
    }
  };

  return { handleSelect, selectError, selectingGroupId };
}
