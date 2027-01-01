import { useMemo, useState } from "react";
import {
  getNormalizeReasonErrorMessage,
  normalizeSystemAdminReason,
} from "../../../../lib/domain/systemAdmin/reason";

/**
 * 操作理由入力を対象・開閉ごとに初期化して検証する。
 * suppressEmptyError は、未入力のあいだだけエラー表示を出さない画面用。
 * 送信可否は reasonResult で判定するため、未入力でも送信はできない。
 */
export function useSystemAdminActionReason({
  open,
  targetKey,
  suppressEmptyError = false,
}: {
  open: boolean;
  targetKey: string | null;
  suppressEmptyError?: boolean;
}) {
  const [reason, setReason] = useState("");
  const contextKey = `${open}:${targetKey ?? ""}`;
  const [prevContextKey, setPrevContextKey] = useState(contextKey);
  if (prevContextKey !== contextKey) {
    setPrevContextKey(contextKey);
    if (open) setReason("");
  }

  const normalizedReason = reason.trim();
  const reasonResult = useMemo(() => normalizeSystemAdminReason(reason), [reason]);
  const reasonError =
    reasonResult.success || (suppressEmptyError && reason.length === 0)
      ? ""
      : getNormalizeReasonErrorMessage(reasonResult.error);

  return { normalizedReason, reason, reasonError, reasonResult, setReason };
}
