import { api } from "../../../../convex/_generated/api";
import { useState } from "react";
import { useAuth, useReverification } from "@clerk/react";
import { isReverificationCancelledError } from "@clerk/react/errors";
import { useAction } from "convex/react";
import { ConvexError } from "convex/values";
import { useNavigate } from "react-router-dom";
import { ACCOUNT_DELETION_REAUTHENTICATION_FAILED_CODE } from "../../../../lib/domain/accountDeletion/reverification";

const REAUTHENTICATION_FAILED_MESSAGE =
  "本人確認を完了できなかったため、アカウント削除は開始されていません。続けるには、もう一度「アカウントを削除する」を押して本人確認を完了してください。";

function isStrictReverificationHint(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const clerkError = (value as { clerk_error?: unknown }).clerk_error;
  if (typeof clerkError !== "object" || clerkError === null) return false;
  const metadata = (clerkError as { metadata?: unknown }).metadata;
  if (typeof metadata !== "object" || metadata === null) return false;
  return (
    (clerkError as { type?: unknown }).type === "forbidden" &&
    (clerkError as { reason?: unknown }).reason === "reverification-error" &&
    (metadata as { reverification?: unknown }).reverification === "strict"
  );
}

function isReauthenticationFailedError(error: unknown): boolean {
  if (!(error instanceof ConvexError)) return false;
  if (typeof error.data !== "object" || error.data === null) return false;
  return (error.data as { code?: unknown }).code === ACCOUNT_DELETION_REAUTHENTICATION_FAILED_CODE;
}

/** 本人確認つきのアカウント削除開始と失敗表示を管理する。 */
export function useAccountDeletionSubmit() {
  const requestDeletion = useAction(api.accountDeletionActions.requestAccountDeletion);
  const { getToken } = useAuth();
  const requestDeletionWithReverification = useReverification(
    async ({ confirmationText }: { confirmationText: string }) => {
      const sessionToken = await getToken({ skipCache: true });
      if (!sessionToken) throw new Error("Session token unavailable");
      return await requestDeletion({ confirmationText, sessionToken });
    },
  );
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submitDeletion = async (confirmationText: string) => {
    setSubmitting(true);
    setError("");
    try {
      const result: unknown = await requestDeletionWithReverification({ confirmationText });
      if (isStrictReverificationHint(result)) {
        setError(REAUTHENTICATION_FAILED_MESSAGE);
        setSubmitting(false);
        return;
      }
      if (typeof result !== "string") throw new Error("Account deletion did not start");
      navigate("/settings/account/delete/status", { replace: true });
    } catch (caught) {
      if (isReverificationCancelledError(caught)) {
        setError(
          "本人確認がキャンセルされたため、アカウント削除は開始されていません。続けるには、もう一度「アカウントを削除する」を押して本人確認を完了してください。",
        );
      } else if (isReauthenticationFailedError(caught)) {
        setError(REAUTHENTICATION_FAILED_MESSAGE);
      } else {
        setError("アカウント削除を開始できませんでした。内容を確認してもう一度お試しください。");
      }
      setSubmitting(false);
    }
  };

  return { error, setError, submitting, submitDeletion };
}
