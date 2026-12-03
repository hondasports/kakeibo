import { useState } from "react";
import {
  getNormalizeReasonErrorMessage,
  normalizeSystemAdminReason,
} from "../../../../lib/domain/systemAdmin/reason";

/** 操作対象が変わったときだけ理由入力を初期化する。 */
export function useMembershipChangeReason(contextKey: string, open: boolean) {
  const [reason, setReason] = useState("");
  const [prevContextKey, setPrevContextKey] = useState(contextKey);
  if (prevContextKey !== contextKey) {
    setPrevContextKey(contextKey);
    if (open) setReason("");
  }

  const reasonResult = normalizeSystemAdminReason(reason);
  return {
    normalizedReason: reason.trim(),
    reason,
    reasonError: reasonResult.success ? "" : getNormalizeReasonErrorMessage(reasonResult.error),
    reasonResult,
    setReason,
  };
}
