import { api } from "../../../../convex/_generated/api";
import { useCallback, useEffect, useState } from "react";
import { useAction } from "convex/react";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { GroupDetail } from "./useSystemAdminGroupDetail";

/** システム管理画面のグループ詳細取得と再読込を管理する。 */
export function useSystemAdminGroupDetailData(groupId: string | undefined) {
  const getGroupDetail = useAction(api.systemAdminSearch.getGroupDetail);
  const [detail, setDetail] = useState<GroupDetail | null | undefined>(undefined);
  const [error, setError] = useState(false);

  const fetchDetail = useCallback(async () => {
    if (!groupId) return;
    try {
      const response = await getGroupDetail({ groupId: groupId as Id<"groups"> });
      setDetail(response as GroupDetail | null);
    } catch {
      setError(true);
    }
  }, [getGroupDetail, groupId]);

  const load = useCallback(async () => {
    setDetail(undefined);
    setError(false);
    await fetchDetail();
  }, [fetchDetail]);

  const [prevGroupId, setPrevGroupId] = useState(groupId);
  if (prevGroupId !== groupId) {
    setPrevGroupId(groupId);
    setDetail(undefined);
    setError(false);
  }

  useEffect(() => {
    if (!groupId) return;
    let cancelled = false;
    getGroupDetail({ groupId: groupId as Id<"groups"> })
      .then((response) => {
        if (!cancelled) setDetail(response as GroupDetail | null);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [getGroupDetail, groupId]);

  return { detail, error, load };
}
