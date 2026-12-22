import type { UserIdentity } from "convex/server";
import { vi } from "vitest";
import type { ActionCtx } from "../_generated/server";

// ---------------------------------------------------------------------------
// テスト用ヘルパー
// ---------------------------------------------------------------------------

export { createIdentity } from "../testUtils/common";

export const GROUP_ID = "group-001";

/**
 * ActionCtx の最小モックを生成する。
 *
 * - ctx.auth.getUserIdentity() は identity を返す
 * - ctx.db.query("groupMembers").withIndex("by_user_id").unique() はグループメンバーを返す
 */
export function createActionCtx(identity: UserIdentity | null): ActionCtx {
  const groupMember =
    identity !== null
      ? {
          _id: "member-001",
          _creationTime: 1000,
          groupId: GROUP_ID,
          userId: identity.tokenIdentifier,
          role: "owner",
        }
      : null;

  return {
    auth: {
      getUserIdentity: vi.fn<() => Promise<UserIdentity | null>>().mockResolvedValue(identity),
    },
    db: {
      query: vi.fn().mockImplementation((_tableName: string) => ({
        withIndex: vi
          .fn()
          .mockImplementation((_indexName: string, builder?: (q: unknown) => unknown) => {
            if (builder) {
              const q = { eq: vi.fn().mockImplementation(() => q) };
              builder(q);
            }
            return { unique: vi.fn().mockResolvedValue(groupMember) };
          }),
      })),
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any as ActionCtx;
}

/**
 * process.env をテスト用の値で上書きし、テスト後に復元するヘルパー。
 */
export { withEnv } from "../testUtils/common";

/** 有効な data URL スタブ（テスト用の小さな文字列） */
export const VALID_IMAGE_DATA_URL = "data:image/jpeg;base64," + "A".repeat(100);

/** 5MB を超える data URL スタブ */
export const OVERSIZED_IMAGE_DATA_URL = "data:image/jpeg;base64," + "A".repeat(5_000_001);

// ---------------------------------------------------------------------------
// テスト
// ---------------------------------------------------------------------------
