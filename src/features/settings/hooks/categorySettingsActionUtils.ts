import type { Dispatch, SetStateAction } from "react";
import type { Id } from "../../../../convex/_generated/dataModel";
import {
  getErrorMessage,
  serverErrorField,
  type CategoryFieldErrors,
  type FailedAction,
} from "./categorySettingsModel";

export type CategorySettingsActionState = {
  currentGroupId: Id<"groups"> | null;
  setSavingTarget: Dispatch<SetStateAction<string | null>>;
  setError: Dispatch<SetStateAction<string>>;
  setSnackbar: Dispatch<SetStateAction<string>>;
  setLastFailedAction: Dispatch<SetStateAction<FailedAction | null>>;
};

/** サーバーエラーを該当フィールドまたは全体エラーへ反映する。 */
export function applyCategoryServerError(
  caughtError: unknown,
  fallback: string,
  setFieldErrors: (errors: CategoryFieldErrors) => void,
  setError: (value: string) => void,
) {
  const message = getErrorMessage(caughtError, fallback);
  const field = serverErrorField(caughtError);
  if (field !== null) {
    setFieldErrors({ [field]: message });
    return;
  }
  setError(message);
}
