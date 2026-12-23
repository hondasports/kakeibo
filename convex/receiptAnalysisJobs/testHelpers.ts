import type { UserIdentity } from "convex/server";
import { vi } from "vitest";
import type { ActionCtx, MutationCtx, QueryCtx } from "../_generated/server";
import { createTestGroupDoc } from "../testUtils/common";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export { createIdentity } from "../testUtils/common";

export const GROUP_ID = "group-001";

export function createMutationCtx(
  identity: UserIdentity | null,
  opts: {
    docs?: Record<string, unknown>;
    insertedIds?: string[];
    queryResult?: unknown[];
  } = {},
): MutationCtx {
  const insertedIds = opts.insertedIds ?? ["new-batch-id", "new-job-id-0", "new-job-id-1"];
  let insertCallCount = 0;
  const insertMock = vi
    .fn()
    .mockImplementation(async (_table: string, fields: Record<string, unknown>) => {
      const nextId = insertedIds[Math.min(insertCallCount, insertedIds.length - 1)];
      insertCallCount += 1;
      if (opts.docs) {
        opts.docs[nextId] = { _id: nextId, ...fields };
      }
      return nextId;
    });
  const patchMock = vi.fn().mockResolvedValue(undefined);
  const deleteMock = vi.fn().mockResolvedValue(undefined);
  const runAfterMock = vi.fn().mockResolvedValue(undefined);
  const getMock = vi.fn().mockImplementation(async (id: string) => {
    if (opts.docs && id in opts.docs) {
      return opts.docs[id];
    }
    if (identity !== null && id === GROUP_ID) {
      return createTestGroupDoc(GROUP_ID);
    }
    return null;
  });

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

  const queryMock = vi.fn().mockImplementation((_tableName: string) => ({
    withIndex: vi
      .fn()
      .mockImplementation((_indexName: string, builder?: (q: unknown) => unknown) => {
        // groupMembers の by_user_id クエリはグループメンバーを返す
        if (_indexName === "by_user_id") {
          if (builder) {
            const q = { eq: vi.fn().mockImplementation(() => q) };
            builder(q);
          }
          return { unique: vi.fn().mockResolvedValue(groupMember) };
        }
        // by_group_id_and_user_id は指定グループのメンバーだけを返す。
        // GROUP_ID 以外のグループでは非所属として null を返す。
        if (_indexName === "by_group_id_and_user_id") {
          const eqValues: unknown[] = [];
          if (builder) {
            const q = {
              eq: vi.fn().mockImplementation((_field: string, value: unknown) => {
                eqValues.push(value);
                return q;
              }),
            };
            builder(q);
          }
          const matches = eqValues[0] === GROUP_ID && eqValues[1] === identity?.tokenIdentifier;
          return { unique: vi.fn().mockResolvedValue(matches ? groupMember : null) };
        }
        return {
          collect: vi.fn().mockResolvedValue(opts.queryResult ?? []),
          take: vi.fn().mockResolvedValue(opts.queryResult ?? []),
          order: vi.fn().mockImplementation(() => ({
            collect: vi.fn().mockResolvedValue(opts.queryResult ?? []),
            take: vi.fn().mockResolvedValue(opts.queryResult ?? []),
          })),
          unique: vi.fn().mockResolvedValue(null),
        };
      }),
  }));

  return {
    auth: {
      getUserIdentity: vi.fn().mockResolvedValue(identity),
    },
    scheduler: {
      runAfter: runAfterMock,
    },
    db: {
      insert: insertMock,
      patch: patchMock,
      get: getMock,
      delete: deleteMock,
      query: queryMock,
    },
  } as unknown as MutationCtx;
}

export function createQueryCtx(
  identity: UserIdentity | null,
  opts: {
    docs?: Record<string, unknown>;
    queryResult?: unknown[];
  } = {},
): QueryCtx {
  const getMock = vi.fn().mockImplementation(async (id: string) => {
    if (opts.docs && id in opts.docs) {
      return opts.docs[id];
    }
    if (identity !== null && id === GROUP_ID) {
      return createTestGroupDoc(GROUP_ID);
    }
    return null;
  });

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

  const queryMock = vi.fn().mockImplementation((_tableName: string) => ({
    withIndex: vi
      .fn()
      .mockImplementation((_indexName: string, builder?: (q: unknown) => unknown) => {
        // groupMembers の by_user_id クエリはグループメンバーを返す
        if (_indexName === "by_user_id") {
          if (builder) {
            const q = { eq: vi.fn().mockImplementation(() => q) };
            builder(q);
          }
          return { unique: vi.fn().mockResolvedValue(groupMember) };
        }
        return {
          order: vi.fn().mockImplementation(() => ({
            take: vi.fn().mockResolvedValue(opts.queryResult ?? []),
            collect: vi.fn().mockResolvedValue(opts.queryResult ?? []),
          })),
          unique: vi.fn().mockResolvedValue(null),
        };
      }),
  }));

  return {
    auth: {
      getUserIdentity: vi.fn().mockResolvedValue(identity),
    },
    db: {
      get: getMock,
      query: queryMock,
    },
  } as unknown as QueryCtx;
}

export function createActionCtx(identity: UserIdentity | null): ActionCtx {
  const runQueryMock = vi.fn().mockResolvedValue({});
  const runMutationMock = vi.fn().mockResolvedValue({});

  return {
    auth: {
      getUserIdentity: vi.fn().mockResolvedValue(identity),
    },
    runQuery: runQueryMock,
    runMutation: runMutationMock,
  } as unknown as ActionCtx;
}

export { VALID_IMAGE_DATA_URL, withEnv } from "../testUtils/common";

export function createInternalCtx({
  docs = {},
  jobs = [],
  batches = [],
}: {
  docs?: Record<string, unknown>;
  jobs?: unknown[];
  batches?: unknown[];
} = {}) {
  const get = vi.fn().mockImplementation(async (id: string) => docs[id] ?? null);
  const patch = vi.fn().mockResolvedValue(undefined);
  const remove = vi.fn().mockResolvedValue(undefined);
  let insertCount = 0;
  const insert = vi
    .fn()
    .mockImplementation(async (_table: string, fields: Record<string, unknown>) => {
      const id = `inserted-${insertCount++}`;
      docs[id] = { _id: id, ...fields };
      return id;
    });
  const runAfter = vi.fn().mockResolvedValue(undefined);
  const query = vi.fn().mockImplementation((tableName: string) => ({
    withIndex: vi
      .fn()
      .mockImplementation((_indexName: string, builder?: (q: unknown) => unknown) => {
        const q = {
          eq: vi.fn().mockImplementation(() => q),
          lt: vi.fn().mockImplementation(() => q),
          lte: vi.fn().mockImplementation(() => q),
          gt: vi.fn().mockImplementation(() => q),
          gte: vi.fn().mockImplementation(() => q),
        };
        builder?.(q);
        const rows = tableName === "receiptAnalysisBatches" ? batches : jobs;
        return {
          order: vi.fn().mockReturnThis(),
          collect: vi.fn().mockResolvedValue(rows),
          take: vi
            .fn()
            .mockImplementation(async (limit: number) =>
              tableName === "receiptAnalysisBatches" ? rows.slice(0, limit) : rows,
            ),
        };
      }),
  }));

  return {
    db: { get, patch, delete: remove, insert, query },
    scheduler: { runAfter },
  } as unknown as MutationCtx & QueryCtx;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------
