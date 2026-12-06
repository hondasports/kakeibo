import { useReducer } from "react";
import { useSearchParams } from "react-router-dom";
import { useAuth, useClerk, useSignIn, useSignUp } from "@clerk/react";
import type { ClerkSignIn, ClerkSignUp } from "../lib/groupInvitationClerk";
import {
  groupInvitationAcceptReducer,
  initialGroupInvitationAcceptState,
  selectNeedsAccountSwitch,
} from "../lib/groupInvitationAcceptState";
import { useClerkInvitationTicket } from "./useClerkInvitationTicket";
import { useInvitationProfileDetails } from "./useInvitationProfileDetails";

/** 登録後に進む画面。ユーザー初期化はこの画面（認証済みアプリ）側で行われる。 */
export const SERVICE_INVITATION_SUCCESS_PATH = "/group/setup";

/**
 * グループ招待は token でフローを区別するが、システム招待には token が無い。
 * ticket消費の開始条件（token あり）を満たすための固定値で、サーバーには送らない。
 */
const SERVICE_INVITATION_FLOW_KEY = "service-invitation";

/** システム招待の受け入れ（Clerkのticket消費・既存アカウント切替・姓名入力）を束ねる。 */
export function useServiceInvitationAccept() {
  const [searchParams] = useSearchParams();
  const { isLoaded: isClerkLoaded, isSignedIn } = useAuth();
  const { signOut } = useClerk();
  const { signIn: rawSignIn } = useSignIn();
  const { signUp: rawSignUp } = useSignUp();
  const signIn = rawSignIn as unknown as ClerkSignIn | undefined;
  const signUp = rawSignUp as unknown as ClerkSignUp | undefined;
  const [state, dispatch] = useReducer(
    groupInvitationAcceptReducer,
    initialGroupInvitationAcceptState,
  );

  const clerkTicket = searchParams.get("__clerk_ticket");
  const clerkStatus = searchParams.get("__clerk_status");

  const needsAccountSwitch = selectNeedsAccountSwitch({
    isClerkLoaded,
    isSignedIn,
    token: SERVICE_INVITATION_FLOW_KEY,
    clerkTicket,
  });
  const { handleAccountSwitch } = useClerkInvitationTicket({
    isClerkLoaded,
    isSignedIn,
    signOut,
    signIn,
    signUp,
    token: SERVICE_INVITATION_FLOW_KEY,
    clerkTicket,
    clerkStatus,
    fallbackUrl: SERVICE_INVITATION_SUCCESS_PATH,
    dispatch,
  });
  const profileDetails = useInvitationProfileDetails({
    signUp,
    missingProfileFields: state.missingProfileFields,
    fallbackUrl: SERVICE_INVITATION_SUCCESS_PATH,
    dispatch,
  });

  return {
    error: state.error,
    hasTicket: clerkTicket !== null && clerkTicket !== "",
    isSignedIn: Boolean(isSignedIn),
    isCompletingInvitation: state.isCompletingInvitation,
    missingProfileFields: state.missingProfileFields,
    needsProfileDetails: state.needsProfileDetails,
    needsAccountSwitch,
    handleAccountSwitch,
    ...profileDetails,
  };
}
