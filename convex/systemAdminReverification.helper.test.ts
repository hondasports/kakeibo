import { ConvexError } from "convex/values";
import { describe, expect, it, vi } from "vitest";
import { runSystemAdminReverifiedOperation } from "./systemAdminReverification";
import { SYSTEM_ADMIN_REAUTHENTICATION_FAILED_CODE } from "../lib/domain/systemAdmin/reverification";
import type { SessionTokenVerifier } from "../lib/domain/auth/sessionTokenVerifier";

const NOW_IN_SECONDS = Math.floor(Date.now() / 1000);
const identity = {
  tokenIdentifier: "admin",
  subject: "clerk-admin",
  issuer: "https://issuer.example",
};

function verifier(overrides: Record<string, unknown> = {}): SessionTokenVerifier {
  return {
    async verify() {
      return {
        kind: "verified",
        claims: {
          iss: identity.issuer,
          sub: identity.subject,
          sid: "session-id",
          iat: NOW_IN_SECONDS,
          fva: [0, -1],
          ...overrides,
        },
      };
    },
  };
}

function createCtx() {
  const runQuery = vi.fn(async () => ({ tokenIdentifier: identity.tokenIdentifier }));
  const ctx = {
    auth: { getUserIdentity: vi.fn(async () => identity) },
    runQuery,
  } as unknown as Parameters<typeof runSystemAdminReverifiedOperation>[0];
  return { ctx, runQuery };
}

describe("runSystemAdminReverifiedOperation", () => {
  it("active admin確認とstrict判定の後だけoperationを呼び、sessionTokenを渡さない", async () => {
    const { ctx, runQuery } = createCtx();
    const operation = vi.fn(async () => "done");
    const result = await runSystemAdminReverifiedOperation(
      ctx,
      { sessionToken: "token", targetUserId: "target", reason: "理由" },
      operation,
      { sessionTokenVerifier: verifier() },
    );

    expect(result).toBe("done");
    expect(runQuery).toHaveBeenCalledTimes(1);
    expect(operation).toHaveBeenCalledWith({ targetUserId: "target", reason: "理由" });
    expect(JSON.stringify(operation.mock.calls)).not.toContain("sessionToken");
  });

  it("strict不足ならhintを返しoperationを呼ばない", async () => {
    const { ctx } = createCtx();
    const operation = vi.fn(async () => "done");
    const result = await runSystemAdminReverifiedOperation(
      ctx,
      { sessionToken: "token" },
      operation,
      { sessionTokenVerifier: verifier({ fva: [10, -1] }) },
    );

    expect(result).toEqual({
      clerk_error: {
        type: "forbidden",
        reason: "reverification-error",
        metadata: { reverification: "strict" },
      },
    });
    expect(operation).not.toHaveBeenCalled();
  });

  it("token検証や主体が不正なら詳細を返さずoperationを呼ばない", async () => {
    const { ctx } = createCtx();
    const operation = vi.fn(async () => "done");
    let thrown: unknown;
    try {
      await runSystemAdminReverifiedOperation(ctx, { sessionToken: "token" }, operation, {
        sessionTokenVerifier: verifier({ sub: "clerk-other" }),
      });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(ConvexError);
    expect((thrown as ConvexError<{ code: string }>).data).toEqual({
      code: SYSTEM_ADMIN_REAUTHENTICATION_FAILED_CODE,
    });
    expect(String(thrown)).not.toContain("token");
    expect(operation).not.toHaveBeenCalled();
  });

  it("active admin確認に失敗したらtoken検証・operationの前に拒否する", async () => {
    const { ctx, runQuery } = createCtx();
    runQuery.mockRejectedValue(new ConvexError("システム管理者権限が必要です"));
    const verify = vi.fn();
    const operation = vi.fn(async () => "done");

    await expect(
      runSystemAdminReverifiedOperation(ctx, { sessionToken: "token" }, operation, {
        sessionTokenVerifier: { verify },
      }),
    ).rejects.toThrow("システム管理者権限が必要です");
    expect(verify).not.toHaveBeenCalled();
    expect(operation).not.toHaveBeenCalled();
  });
});
