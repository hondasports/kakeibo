import { reverificationError } from "@clerk/backend/internal";
import { ConvexError, v } from "convex/values";
import type { ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { ReverificationRequirement } from "../lib/domain/auth/reverification";
import { verifySessionTokenReverification } from "../lib/domain/auth/sessionTokenReverification";
import type { SessionTokenVerifier } from "../lib/domain/auth/sessionTokenVerifier";
import { SYSTEM_ADMIN_REAUTHENTICATION_FAILED_CODE } from "../lib/domain/systemAdmin/reverification";
import { createClerkSessionTokenVerifier } from "../lib/convex/auth/clerkSessionTokenVerifier";

export const systemAdminReverificationHintValidator = v.object({
  clerk_error: v.object({
    type: v.literal("forbidden"),
    reason: v.literal("reverification-error"),
    metadata: v.object({ reverification: v.literal("strict") }),
  }),
});

export type SystemAdminReverificationHint = {
  clerk_error: {
    type: "forbidden";
    reason: "reverification-error";
    metadata: { reverification: "strict" };
  };
};

type SystemAdminReverificationDeps = {
  sessionTokenVerifier?: SessionTokenVerifier;
  requirement?: ReverificationRequirement;
};

function createReverificationHint(): SystemAdminReverificationHint {
  return reverificationError("strict") as SystemAdminReverificationHint;
}

function throwReauthenticationFailed(): never {
  throw new ConvexError({ code: SYSTEM_ADMIN_REAUTHENTICATION_FAILED_CODE });
}

/**
 * system admin公開actionの共通入口。
 * active admin確認とsession token再認証判定を、状態変更・外部サービス呼び出しの前に完了させる。
 */
export async function runSystemAdminReverifiedOperation<
  Args extends { sessionToken: string },
  Result,
>(
  ctx: ActionCtx,
  args: Args,
  operation: (args: Omit<Args, "sessionToken">) => Promise<Result>,
  deps: SystemAdminReverificationDeps = {},
): Promise<Result | SystemAdminReverificationHint> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new ConvexError("システム管理者権限が必要です");
  await ctx.runQuery(internal.systemAdminEntry.authorizeSystemAdmin, {});

  const verifier =
    deps.sessionTokenVerifier ??
    createClerkSessionTokenVerifier({ secretKey: process.env.CLERK_SECRET_KEY });
  const evaluation = await verifySessionTokenReverification({
    verifier,
    sessionToken: args.sessionToken,
    identity,
    requirement: deps.requirement ?? "strict",
    nowInSeconds: Date.now() / 1000,
  });
  if (evaluation === "invalid") throwReauthenticationFailed();
  if (evaluation === "reverification_required") return createReverificationHint();

  const { sessionToken: _sessionToken, ...writeArgs } = args;
  return await operation(writeArgs as Omit<Args, "sessionToken">);
}
