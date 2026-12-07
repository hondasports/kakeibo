import { ConvexError } from "convex/values";
import {
  getNormalizeReasonErrorMessage,
  normalizeSystemAdminReason,
} from "../../domain/systemAdmin/reason";

/** システム管理者の操作理由を検証し、正規化した値を返す。不正なら日本語のエラーを投げる。 */
export function requireNormalizedReason(reason: string): string {
  const result = normalizeSystemAdminReason(reason);
  if (!result.success) {
    throw new ConvexError(getNormalizeReasonErrorMessage(result.error));
  }
  return result.reason;
}
