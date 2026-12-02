import { api } from "../../../../convex/_generated/api";
import { useState } from "react";
import { useMutation } from "convex/react";

/** 失敗した退会処理の再試行を管理する。 */
export function useAccountDeletionRetry() {
  const retry = useMutation(api.accountDeletion.retryAccountDeletion);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState("");

  const handleRetry = async () => {
    setRetrying(true);
    setRetryError("");
    try {
      await retry({});
    } catch {
      setRetryError("再試行を開始できませんでした。しばらくしてからもう一度お試しください。");
    } finally {
      setRetrying(false);
    }
  };

  return { handleRetry, retryError, retrying };
}
