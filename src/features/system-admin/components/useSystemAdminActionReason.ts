import { useMemo, useState } from "react";
import {
  getNormalizeReasonErrorMessage,
  normalizeSystemAdminReason,
} from "../../../../lib/domain/systemAdmin/reason";

/** 操作理由入力を対象・開閉ごとに初期化して検証する。 */
export function useSystemAdminActionReason({
  open,
  targetKey,
}: {
  open: boolean;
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
  const reasonError = useMemo(() => {
    const result = normalizeSystemAdminReason(normalizedReason);
    if (!result.success) {
      return getNormalizeReasonErrorMessage(result.error);
    }
    return "";
  }, [normalizedReason]);

  return { normalizedReason, reason, reasonError, setReason };
}
