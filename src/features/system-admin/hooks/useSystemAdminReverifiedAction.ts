import { useAuth, useReverification } from "@clerk/react";
import { isReverificationCancelledError } from "@clerk/react/errors";
import { useAction } from "convex/react";
import type { FunctionReference } from "convex/server";
import { ConvexError } from "convex/values";
import { SYSTEM_ADMIN_REAUTHENTICATION_FAILED_CODE } from "../../../../lib/domain/systemAdmin/reverification";
import { getConvexErrorMessage } from "../../auth";

export const SYSTEM_ADMIN_REVERIFICATION_GUIDANCE =
  "本人確認を完了できなかったため、操作は実行されていません。入力内容は保持されています。続けるには、もう一度操作して本人確認を完了してください。";

export function isSystemAdminReverificationHint(value: unknown): boolean {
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

function isSystemAdminReauthenticationFailedError(error: unknown): boolean {
  if (!(error instanceof ConvexError)) return false;
  if (typeof error.data !== "object" || error.data === null) return false;
  return (error.data as { code?: unknown }).code === SYSTEM_ADMIN_REAUTHENTICATION_FAILED_CODE;
}

/** キャンセル・再確認未完了・token不正を、通常の業務エラーと分けて案内する。 */
export function getSystemAdminWriteErrorMessage(
  error: unknown,
  fallback: string,
  options: { useCauseMessage?: boolean } = {},
): string {
  if (isReverificationCancelledError(error) || isSystemAdminReauthenticationFailedError(error)) {
    return SYSTEM_ADMIN_REVERIFICATION_GUIDANCE;
  }
  if (options.useCauseMessage === false) return fallback;
  return getConvexErrorMessage(error, fallback);
}

/** system admin公開actionの呼び出し直前にsession tokenを取り直し、Clerk reverificationへ委譲する。 */
export function useSystemAdminReverifiedAction<ActionArgs extends { sessionToken: string }, Result>(
  actionReference: FunctionReference<"action", "public", ActionArgs, Result>,
) {
  const runAction = useAction(actionReference) as (args: ActionArgs) => Promise<Result>;
  const { getToken } = useAuth();
  return useReverification(async (args: Omit<ActionArgs, "sessionToken">) => {
    const sessionToken = await getToken({ skipCache: true });
    if (!sessionToken) throw new Error("Session token unavailable");
    return await runAction({ ...args, sessionToken } as ActionArgs);
  });
}
