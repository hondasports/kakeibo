import { api } from "../../../../convex/_generated/api";
import { useCallback, useReducer } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth, useClerk, useSignIn, useSignUp } from "@clerk/react";
import { useAction, useConvexAuth } from "convex/react";
import {
  buildInvitationFallbackUrl,
  type ClerkSignIn,
  type ClerkSignUp,
} from "../lib/groupInvitationClerk";
import {
  groupInvitationAcceptReducer,
  initialGroupInvitationAcceptState,
  selectInvitation,
  selectNeedsAccountSwitch,
  selectNeedsGroupSwitch,
} from "../lib/groupInvitationAcceptState";
import { useClerkInvitationTicket } from "./useClerkInvitationTicket";
import { useInvitationPreviewAndAccept } from "./useInvitationPreviewAndAccept";
import { useInvitationProfileDetails } from "./useInvitationProfileDetails";

/** 招待受諾ページの認証・preview・受諾操作を束ねる。 */
export function useGroupInvitationAccept() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { isLoaded: isClerkLoaded, isSignedIn } = useAuth();
  const { signOut } = useClerk();
  const { signIn: rawSignIn } = useSignIn();
  const { signUp: rawSignUp } = useSignUp();
  const signIn = rawSignIn as unknown as ClerkSignIn | undefined;
  const signUp = rawSignUp as unknown as ClerkSignUp | undefined;
  const { isAuthenticated } = useConvexAuth();
  const previewInvitation = useAction(api.groups.clerkInvitations.previewInvitation);
  const acceptInvitation = useAction(api.groups.clerkInvitations.acceptInvitation);
  const [state, dispatch] = useReducer(
    groupInvitationAcceptReducer,
    initialGroupInvitationAcceptState,
  );

  const token = searchParams.get("token");
  const clerkTicket = searchParams.get("__clerk_ticket");
  const clerkStatus = searchParams.get("__clerk_status");
  const fallbackUrl = buildInvitationFallbackUrl(token);

  const needsAccountSwitch = selectNeedsAccountSwitch({
    isClerkLoaded,
    isSignedIn,
    token,
    clerkTicket,
  });
  const invitation = selectInvitation(state, { isAuthenticated, clerkTicket, token });
  const needsGroupSwitch = selectNeedsGroupSwitch(invitation);
  const { handleAccountSwitch } = useClerkInvitationTicket({
    isClerkLoaded,
    isSignedIn,
    signOut,
    signIn,
    signUp,
    token,
    clerkTicket,
    clerkStatus,
    fallbackUrl,
    dispatch,
  });
  const profileDetails = useInvitationProfileDetails({
    signUp,
    missingProfileFields: state.missingProfileFields,
    fallbackUrl,
    dispatch,
  });
  const { handleAcceptInvitation } = useInvitationPreviewAndAccept({
    isAuthenticated,
    token,
    clerkTicket,
    invitation,
    needsGroupSwitch,
    switchActiveGroup: state.switchActiveGroup,
    previewInvitation,
    acceptInvitation,
    navigate,
    dispatch,
  });
  const setSwitchActiveGroup = useCallback((checked: boolean) => {
    dispatch({ type: "switchConsentChanged", checked });
  }, []);

  return {
    error: state.error,
    invitation,
    isPreviewLoading: state.isPreviewLoading,
    needsGroupSwitch,
    switchActiveGroup: state.switchActiveGroup,
    setSwitchActiveGroup,
    handleAcceptInvitation,
    isCompletingInvitation: state.isCompletingInvitation,
    missingProfileFields: state.missingProfileFields,
    needsProfileDetails: state.needsProfileDetails,
    needsAccountSwitch,
    handleAccountSwitch,
    token,
    ...profileDetails,
  };
}
