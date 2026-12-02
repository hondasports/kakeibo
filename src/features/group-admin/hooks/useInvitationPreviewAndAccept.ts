import type { Id } from "../../../../convex/_generated/dataModel";
import type { GroupInvitationPreview } from "../../../../lib/domain/groups/groupInvitation";
import { useEffect, useRef, type Dispatch } from "react";
import type { NavigateFunction } from "react-router-dom";
import type { GroupInvitationAcceptEvent } from "../lib/groupInvitationAcceptState";

type PreviewInvitation = (args: { token: string }) => Promise<GroupInvitationPreview>;
type AcceptInvitation = (args: {
  token: string;
  switchActiveGroup: boolean;
  expectedActiveGroupId?: Id<"groups">;
}) => Promise<unknown>;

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
  const hasAccepted = useRef(false);

  useEffect(() => {
    let cancelled = false;
    hasAccepted.current = false;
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
  }, [clerkTicket, dispatch, isAuthenticated, previewInvitation, token]);

  const handleAcceptInvitation = async () => {
    if (
      !isAuthenticated ||
      !invitation ||
      !token ||
      clerkTicket ||
      hasAccepted.current ||
      (needsGroupSwitch && !switchActiveGroup)
    ) {
      return;
    }
    hasAccepted.current = true;
    dispatch({ type: "acceptStarted" });
    try {
      await acceptInvitation({
        token,
        switchActiveGroup: needsGroupSwitch && switchActiveGroup,
        ...(invitation.activeGroupId
          ? { expectedActiveGroupId: invitation.activeGroupId as Id<"groups"> }
          : {}),
      });
      navigate("/", { replace: true });
    } catch {
      hasAccepted.current = false;
      dispatch({ type: "acceptFailed" });
      dispatch({ type: "previewStarted" });
      try {
        const details = await previewInvitation({ token });
        dispatch({ type: "previewLoaded", preview: { token, details } });
      } catch {
        dispatch({ type: "previewFailed" });
      }
    } finally {
      dispatch({ type: "processingFinished" });
    }
  };

  return { handleAcceptInvitation };
}
