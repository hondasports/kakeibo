import { useMemo, useState } from "react";
import {
  getNormalizeReasonErrorMessage,
  normalizeSystemAdminReason,
} from "../../../../lib/domain/systemAdmin/reason";

/** 操作理由入力を対象・開閉ごとに初期化して検証する。 */
export function useSystemAdminActionReason({
  open,
  suppressEmptyError = false,
  targetKey,
}: {
  open: boolean;
  suppressEmptyError?: boolean;
  targetKey: string | null;
}) {
  const [reason, setReason] = useState("");
  const contextKey = `${open}:${targetKey ?? ""}`;
  const [prevContextKey, setPrevContextKey] = useState(contextKey);
  if (prevContextKey !== contextKey) {
    setPrevContextKey(contextKey);
    if (open) setReason("");
  }

  const normalizedReason = reason.trim();
  const isUntouched = suppressEmptyError && reason.length === 0;
  const reasonError = useMemo(() => {
    if (isUntouched) return "";
    const result = normalizeSystemAdminReason(normalizedReason);
    if (!result.success) {
      return getNormalizeReasonErrorMessage(result.error);
    }
    return "";
  }, [isUntouched, normalizedReason]);

  return { normalizedReason, reason, reasonError, setReason };
}
