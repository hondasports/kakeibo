import { useEffect, useRef, type Dispatch } from "react";
import {
  CLERK_STATUS_SIGN_IN,
  type ClerkSignIn,
  type ClerkSignUp,
} from "../lib/groupInvitationClerk";
import { consumeClerkInvitationTicket } from "../lib/groupInvitationClerkFlow";
import type { GroupInvitationAcceptEvent } from "../lib/groupInvitationAcceptState";

type SignOut = (options: { redirectUrl: string }) => Promise<unknown>;
type ClerkTicketOutcome = Awaited<ReturnType<typeof consumeClerkInvitationTicket>>;

/** ticket消費で検出した不足項目を画面状態へ反映する。 */
function dispatchTicketOutcome(
  outcome: ClerkTicketOutcome,
  dispatch: Dispatch<GroupInvitationAcceptEvent>,
) {
  if (outcome.kind !== "requirementsDetected") {
    return;
  }
  if (outcome.resolution === "unsupported") {
    console.error(
      "[GroupInvitationAcceptPage] unsupported Clerk invitation requirements:",
      outcome.missingFields,
    );
  }
  dispatch({
    type: "clerkRequirementsDetected",
    missingFields: outcome.missingFields,
    resolution: outcome.resolution,
  });
}

type ClerkInvitationStartState = {
  clerkTicket: string | null;
  hasStarted: boolean;
  isClerkLoaded: boolean;
  token: string | null;
};

/** ticket消費またはアカウント切替に必要な共通前提を判定する。 */
function hasClerkInvitationFlowRequirements({
  clerkTicket,
  hasStarted,
  isClerkLoaded,
  token,
}: ClerkInvitationStartState) {
  return Boolean(isClerkLoaded && token && clerkTicket && !hasStarted);
}

/** Clerk ticketに必要な認証strategyを返す。 */
function resolveClerkTicketStrategy({
  clerkStatus,
  signIn,
  signUp,
}: {
  clerkStatus: string | null;
  signIn: ClerkSignIn | undefined;
  signUp: ClerkSignUp | undefined;
}) {
  const shouldUseSignIn = clerkStatus === CLERK_STATUS_SIGN_IN;
  return (shouldUseSignIn && !signIn) || (!shouldUseSignIn && !signUp) ? null : shouldUseSignIn;
}

/** サインイン中アカウントを招待ticketへ切り替える。 */
async function runClerkAccountSwitch({
  dispatch,
  hasStartedClerkInvitation,
  signOut,
}: {
  dispatch: Dispatch<GroupInvitationAcceptEvent>;
  hasStartedClerkInvitation: { current: boolean };
  signOut: SignOut;
}) {
  hasStartedClerkInvitation.current = true;
  dispatch({ type: "accountSwitchStarted" });
  try {
    await signOut({ redirectUrl: `${window.location.pathname}${window.location.search}` });
  } catch (caughtError: unknown) {
    hasStartedClerkInvitation.current = false;
    console.error("[GroupInvitationAcceptPage] failed to sign out current session:", caughtError);
    dispatch({ type: "accountSwitchFailed" });
  } finally {
    dispatch({ type: "processingFinished" });
  }
}

/** Clerk招待ticketを非同期で消費し、結果を画面状態へ送る。 */
function consumeClerkInvitationTicketAsync({
  clerkTicket,
  dispatch,
  fallbackUrl,
  hasStartedClerkInvitation,
  shouldUseSignIn,
  signIn,
  signUp,
}: {
  clerkTicket: string;
  dispatch: Dispatch<GroupInvitationAcceptEvent>;
  fallbackUrl: string;
  hasStartedClerkInvitation: { current: boolean };
  shouldUseSignIn: boolean;
  signIn: ClerkSignIn | undefined;
  signUp: ClerkSignUp | undefined;
}) {
  hasStartedClerkInvitation.current = true;

  Promise.resolve()
    .then(() => {
      dispatch({ type: "clerkTicketStarted" });
      return consumeClerkInvitationTicket({
        signIn,
        signUp,
        shouldUseSignIn,
        clerkTicket,
        fallbackUrl,
      });
    })
    .then((outcome) => {
      dispatchTicketOutcome(outcome, dispatch);
    })
    .catch((caughtError: unknown) => {
      hasStartedClerkInvitation.current = false;
      console.error("[GroupInvitationAcceptPage] failed to consume Clerk invitation:", caughtError);
      dispatch({ type: "clerkTicketFailed" });
    })
    .finally(() => {
      dispatch({ type: "processingFinished" });
    });
}

/** 既存アカウントの招待切替を開始する。 */
function useClerkAccountSwitch({
  clerkTicket,
  dispatch,
  hasStartedClerkInvitation,
  isClerkLoaded,
  isSignedIn,
  signOut,
  token,
}: {
  clerkTicket: string | null;
  dispatch: Dispatch<GroupInvitationAcceptEvent>;
  hasStartedClerkInvitation: { current: boolean };
  isClerkLoaded: boolean;
  isSignedIn: boolean | undefined;
  signOut: SignOut;
  token: string | null;
}) {
  return async () => {
    if (
      !isSignedIn ||
      !hasClerkInvitationFlowRequirements({
        clerkTicket,
        hasStarted: hasStartedClerkInvitation.current,
        isClerkLoaded,
        token,
      })
    ) {
      return;
    }
    await runClerkAccountSwitch({ dispatch, hasStartedClerkInvitation, signOut });
  };
}

/** 未ログイン時のClerk招待ticket消費を開始する。 */
function useClerkTicketConsumption({
  clerkStatus,
  clerkTicket,
  dispatch,
  fallbackUrl,
  hasStartedClerkInvitation,
  isClerkLoaded,
  isSignedIn,
  signIn,
  signUp,
  token,
}: {
  clerkStatus: string | null;
  clerkTicket: string | null;
  dispatch: Dispatch<GroupInvitationAcceptEvent>;
  fallbackUrl: string;
  hasStartedClerkInvitation: { current: boolean };
  isClerkLoaded: boolean;
  isSignedIn: boolean | undefined;
  signIn: ClerkSignIn | undefined;
  signUp: ClerkSignUp | undefined;
  token: string | null;
}) {
  useEffect(() => {
    if (
      isSignedIn ||
      !hasClerkInvitationFlowRequirements({
        clerkTicket,
        hasStarted: hasStartedClerkInvitation.current,
        isClerkLoaded,
        token,
      })
    ) {
      return;
    }
    const shouldUseSignIn = resolveClerkTicketStrategy({ clerkStatus, signIn, signUp });
    if (shouldUseSignIn === null || !clerkTicket) {
      return;
    }

    consumeClerkInvitationTicketAsync({
      clerkTicket,
      dispatch,
      fallbackUrl,
      hasStartedClerkInvitation,
      shouldUseSignIn,
      signIn,
      signUp,
    });
  }, [
    clerkStatus,
    clerkTicket,
    dispatch,
    fallbackUrl,
    hasStartedClerkInvitation,
    isClerkLoaded,
    isSignedIn,
    signIn,
    signUp,
    token,
  ]);
}

/** Clerk招待ticketの消費と既存アカウント切替を管理する。 */
export function useClerkInvitationTicket({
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
}: {
  isClerkLoaded: boolean;
  isSignedIn: boolean | undefined;
  signOut: SignOut;
  signIn: ClerkSignIn | undefined;
  signUp: ClerkSignUp | undefined;
  token: string | null;
  clerkTicket: string | null;
  clerkStatus: string | null;
  fallbackUrl: string;
  dispatch: Dispatch<GroupInvitationAcceptEvent>;
}) {
  const hasStartedClerkInvitation = useRef(false);
  const handleAccountSwitch = useClerkAccountSwitch({
    clerkTicket,
    dispatch,
    hasStartedClerkInvitation,
    isClerkLoaded,
    isSignedIn,
    signOut,
    token,
  });
  useClerkTicketConsumption({
    clerkStatus,
    clerkTicket,
    dispatch,
    fallbackUrl,
    hasStartedClerkInvitation,
    isClerkLoaded,
    isSignedIn,
    signIn,
    signUp,
    token,
  });

  return { handleAccountSwitch };
}
