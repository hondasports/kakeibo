import { api } from "../../../../convex/_generated/api";
import { useCallback, useEffect, useState } from "react";
import { useAction } from "convex/react";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { GroupRole } from "../../../../lib/domain/groups/role";

export type UserDetail = {
  id: string;
  displayName: string;
  userId: string;
  email: string | null;
  activeGroupId: string | null;
  environment: string;
  memberships: { groupId: string; groupName: string; role: GroupRole }[];
  invitations: { groupId: string; groupName: string; status: string }[];
  membershipsTruncated?: boolean;
  invitationsTruncated?: boolean;
};

/** システム管理画面のユーザー詳細を取得・再読込する。 */
export function useSystemAdminUserDetailData(userId: string | undefined) {
  const getUserDetail = useAction(api.systemAdminSearch.getUserDetail);
  const [detail, setDetail] = useState<UserDetail | null | undefined>(undefined);
  const [error, setError] = useState(false);

  const fetchDetail = useCallback(async () => {
    if (!userId) return;
    try {
      const response = await getUserDetail({ userId: userId as Id<"users"> });
      setDetail(response as UserDetail | null);
    } catch {
      setError(true);
    }
  }, [getUserDetail, userId]);

  const load = useCallback(async () => {
    setDetail(undefined);
    setError(false);
    await fetchDetail();
  }, [fetchDetail]);

  const [prevUserId, setPrevUserId] = useState(userId);
  if (prevUserId !== userId) {
    setPrevUserId(userId);
    setDetail(undefined);
    setError(false);
  }

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    getUserDetail({ userId: userId as Id<"users"> })
      .then((response) => {
        if (!cancelled) setDetail(response as UserDetail | null);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [getUserDetail, userId]);

  return { detail, error, load };
}
