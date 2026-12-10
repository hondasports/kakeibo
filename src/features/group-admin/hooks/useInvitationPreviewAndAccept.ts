import type { Id } from "../../../../convex/_generated/dataModel";
import type { GroupInvitationPreview } from "../../../../lib/domain/groups/groupInvitation";
import { useEffect, useRef, type Dispatch, type MutableRefObject } from "react";
import type { NavigateFunction } from "react-router-dom";
import type { GroupInvitationAcceptEvent } from "../lib/groupInvitationAcceptState";

type PreviewInvitation = (args: { token: string }) => Promise<GroupInvitationPreview>;
type AcceptInvitation = (args: {
  token: string;
  switchActiveGroup: boolean;
  expectedActiveGroupId?: Id<"groups">;
}) => Promise<unknown>;

type InvitationFlowContext = {
  clerkTicket: string | null;
  dispatch: Dispatch<GroupInvitationAcceptEvent>;
  isAuthenticated: boolean;
  previewInvitation: PreviewInvitation;
  token: string | null;
};

/** 認証済み招待tokenのpreviewを取得し、画面状態へ反映する。 */
function useInvitationPreviewLoad({
  clerkTicket,
  dispatch,
  hasAcceptedRef,
  isAuthenticated,
  previewInvitation,
  token,
}: InvitationFlowContext & { hasAcceptedRef: MutableRefObject<boolean> }) {
  useEffect(() => {
    let cancelled = false;
    hasAcceptedRef.current = false;
    Promise.resolve().then(async () => {
      if (cancelled) return;
      dispatch({ type: "invitationContextReset" });
      if (!isAuthenticated || !token || clerkTicket) return;
      dispatch({ type: "previewStarted" });
      try {
        const details = await previewInvitation({ token });
        if (!cancelled) dispatch({ type: "previewLoaded", preview: { token, details } });
      } catch {
        if (!cancelled) dispatch({ type: "previewFailed" });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [clerkTicket, dispatch, hasAcceptedRef, isAuthenticated, previewInvitation, token]);
}

/** 招待受諾を開始できるか判定する。 */
function canAcceptInvitation({
  clerkTicket,
  hasAccepted,
  invitation,
  isAuthenticated,
  needsGroupSwitch,
  switchActiveGroup,
  token,
}: {
  clerkTicket: string | null;
  hasAccepted: boolean;
  invitation: GroupInvitationPreview | null;
  isAuthenticated: boolean;
  needsGroupSwitch: boolean;
  switchActiveGroup: boolean;
  token: string | null;
}) {
  return Boolean(
    isAuthenticated &&
    invitation &&
    token &&
    !clerkTicket &&
    !hasAccepted &&
    (!needsGroupSwitch || switchActiveGroup),
  );
}

/** active group確認を含む招待受諾mutation引数を作る。 */
function buildAcceptInvitationArgs({
  invitation,
  needsGroupSwitch,
  switchActiveGroup,
  token,
}: {
  invitation: GroupInvitationPreview;
  needsGroupSwitch: boolean;
  switchActiveGroup: boolean;
  token: string;
}) {
  return {
    token,
    switchActiveGroup: needsGroupSwitch && switchActiveGroup,
    ...(invitation.activeGroupId
      ? { expectedActiveGroupId: invitation.activeGroupId as Id<"groups"> }
      : {}),
  };
}

/** 受諾失敗後に招待previewを最新状態へ読み直す。 */
async function reloadInvitationPreview({
  dispatch,
  previewInvitation,
  token,
}: {
  dispatch: Dispatch<GroupInvitationAcceptEvent>;
  previewInvitation: PreviewInvitation;
  token: string;
}) {
  dispatch({ type: "previewStarted" });
  try {
    const details = await previewInvitation({ token });
    dispatch({ type: "previewLoaded", preview: { token, details } });
  } catch {
    dispatch({ type: "previewFailed" });
  }
}

/** 招待受諾・遷移・失敗時のpreview再取得を実行する。 */
async function runInvitationAcceptance({
  acceptInvitation,
  dispatch,
  hasAcceptedRef,
  invitation,
  navigate,
  needsGroupSwitch,
  previewInvitation,
  switchActiveGroup,
  token,
}: {
  acceptInvitation: AcceptInvitation;
  dispatch: Dispatch<GroupInvitationAcceptEvent>;
  hasAcceptedRef: MutableRefObject<boolean>;
  invitation: GroupInvitationPreview;
  navigate: NavigateFunction;
  needsGroupSwitch: boolean;
  previewInvitation: PreviewInvitation;
  switchActiveGroup: boolean;
  token: string;
}) {
  hasAcceptedRef.current = true;
  dispatch({ type: "acceptStarted" });
  try {
    await acceptInvitation(
      buildAcceptInvitationArgs({ invitation, needsGroupSwitch, switchActiveGroup, token }),
    );
    navigate("/", { replace: true });
  } catch {
    hasAcceptedRef.current = false;
    dispatch({ type: "acceptFailed" });
    await reloadInvitationPreview({ dispatch, previewInvitation, token });
  } finally {
    dispatch({ type: "processingFinished" });
  }
}

/** 招待内容のpreview取得と受諾処理を管理する。 */
export function useInvitationPreviewAndAccept({
  isAuthenticated,
  token,
  clerkTicket,
  invitation,
  needsGroupSwitch,
  switchActiveGroup,
  previewInvitation,
  acceptInvitation,
  navigate,
  dispatch,
}: {
  isAuthenticated: boolean;
  token: string | null;
  clerkTicket: string | null;
  invitation: GroupInvitationPreview | null;
  needsGroupSwitch: boolean;
  switchActiveGroup: boolean;
  previewInvitation: PreviewInvitation;
  acceptInvitation: AcceptInvitation;
  navigate: NavigateFunction;
  dispatch: Dispatch<GroupInvitationAcceptEvent>;
}) {
  const hasAcceptedRef = useRef(false);
  useInvitationPreviewLoad({
    clerkTicket,
    dispatch,
    hasAcceptedRef,
    isAuthenticated,
    previewInvitation,
    token,
  });

  const handleAcceptInvitation = async () => {
    if (
      !canAcceptInvitation({
        clerkTicket,
        hasAccepted: hasAcceptedRef.current,
        invitation,
        isAuthenticated,
        needsGroupSwitch,
        switchActiveGroup,
        token,
      }) ||
      !invitation ||
      !token
    ) {
      return;
    }
    await runInvitationAcceptance({
      acceptInvitation,
      dispatch,
      hasAcceptedRef,
      invitation,
      navigate,
      needsGroupSwitch,
      previewInvitation,
      switchActiveGroup,
      token,
    });
  };

  return { handleAcceptInvitation };
}
