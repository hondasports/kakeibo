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

  const handleAccountSwitch = async () => {
    if (
      !isClerkLoaded ||
      !isSignedIn ||
      !token ||
      !clerkTicket ||
      hasStartedClerkInvitation.current
    ) {
      return;
    }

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
  };

  useEffect(() => {
    if (
      !isClerkLoaded ||
      isSignedIn ||
      !token ||
      !clerkTicket ||
      hasStartedClerkInvitation.current
    ) {
      return;
    }
    const shouldUseSignIn = clerkStatus === CLERK_STATUS_SIGN_IN;
    if ((shouldUseSignIn && !signIn) || (!shouldUseSignIn && !signUp)) {
      return;
    }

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
        console.error(
          "[GroupInvitationAcceptPage] failed to consume Clerk invitation:",
          caughtError,
        );
        dispatch({ type: "clerkTicketFailed" });
      })
      .finally(() => {
        dispatch({ type: "processingFinished" });
      });
  }, [
    clerkStatus,
    clerkTicket,
    dispatch,
    fallbackUrl,
    isClerkLoaded,
    isSignedIn,
    signIn,
    signUp,
    token,
  ]);

  return { handleAccountSwitch };
}
