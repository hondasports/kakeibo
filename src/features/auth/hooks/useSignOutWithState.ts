import { flushSync } from "react-dom";
import { useClerk } from "@clerk/react";
import { getClerkErrorMessage } from "../lib/clerkError";
import { getSignOutState, setSignOutState, useSignOutState } from "./signOutState";

const SIGN_OUT_ERROR_MESSAGE =
  "ログアウトできませんでした。通信状態を確認して、もう一度お試しください。";

export function useSignOutWithState() {
  const { signOut } = useClerk();
  const { pending: isSigningOut, error: signOutError } = useSignOutState();

  const executeSignOut = async () => {
    if (getSignOutState().pending) return;
    flushSync(() => setSignOutState({ pending: true, error: "" }));
    try {
      await signOut({ redirectUrl: "/" });
      setSignOutState({ pending: false, error: "" });
    } catch (caughtError) {
      setSignOutState({
        pending: false,
        error: getClerkErrorMessage(caughtError, SIGN_OUT_ERROR_MESSAGE),
      });
    }
  };

  const clearSignOutError = () => {
    setSignOutState({ pending: false, error: "" });
  };

  return { executeSignOut, isSigningOut, signOutError, clearSignOutError };
}
