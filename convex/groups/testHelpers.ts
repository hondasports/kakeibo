import type { UserIdentity } from "convex/server";
import { vi } from "vitest";
import type { Id } from "../_generated/dataModel";
import type { QueryCtx, MutationCtx } from "../_generated/server";
import type { GroupRole } from "../../lib/domain/groups/role";
import type { AccountDeletionRequestStatus } from "../../lib/domain/accountDeletion/request";

export type GroupDoc = {
  _id: Id<"groups">;
  name: string;
  clerkOrganizationId?: string;
  status?: "active" | "deleted" | "archived";
  deletedAt?: number;
  archivedAt?: number;
  createdAt: number;
  updatedAt: number;
};

export type UserDoc = {
  _id: Id<"users">;
  userId: string;
  displayName: string;
  email?: string;
  activeGroupId?: Id<"groups">;
  createdAt: number;
  updatedAt: number;
};

export type GroupMemberDoc = {
  _id: Id<"groupMembers">;
  groupId: Id<"groups">;
  userId: string;
  role: GroupRole;
  createdAt: number;
  updatedAt: number;
};

export type AccountDeletionRequestDoc = {
  _id: Id<"accountDeletionRequests">;
  userId: string;
  clerkUserId: string;
  status: AccountDeletionRequestStatus;
  leftGroupCount: number;
  deletedGroupCount: number;
  attemptCount: number;
  maxAttempts: number;
  createdAt: number;
  updatedAt: number;
};

type GroupInvitationDoc = {
  _id: Id<"groupInvitations">;
  groupId: Id<"groups">;
  email: string;
  token: string;
  status: "pending" | "accepted" | "revoked" | "expired";
  invitedByUserId: string;
  clerkInvitationId?: string;
  acceptedByUserId?: string;
  acceptedAt?: number;
  createdAt: number;
  updatedAt: number;
};

export function createIdentity(userId: string, email = "owner@example.com"): UserIdentity {
  return {
    tokenIdentifier: userId,
    subject: userId,
    issuer: "https://issuer.example",
    email,
  };
}

function matchesOptionalFilter(
  doc: Record<string, unknown>,
  filters: Record<string, unknown>,
  field: "userId" | "role" | "email" | "status",
): boolean {
  return !(field in filters) || !(field in doc) || doc[field] === filters[field];
}

function matchesGroupIndexedDoc(
  doc: Record<string, unknown>,
  filters: Record<string, unknown>,
): boolean {
  if (doc.groupId !== filters.groupId) {
    return false;
  }
  return (["userId", "role", "email", "status"] as const).every((field) =>
    matchesOptionalFilter(doc, filters, field),
  );
}

function matchesIndexedDoc(
  doc: Record<string, unknown>,
  indexName: string,
  filters: Record<string, unknown>,
): boolean {
  if (indexName.startsWith("by_group_id") && "groupId" in doc) {
    return matchesGroupIndexedDoc(doc, filters);
  }
  if (indexName === "by_token_identifier" && "userId" in doc) {
    return doc.userId === filters.userId;
  }
  if (indexName === "by_email" && "email" in doc) {
    return doc.email === filters.email;
  }
  if (indexName === "by_user_id" && "userId" in doc) {
    return doc.userId === filters.userId;
  }
  if (indexName === "by_user_id_and_role" && "userId" in doc && "role" in doc) {
    return doc.userId === filters.userId && doc.role === filters.role;
  }
  if (indexName === "by_token" && "token" in doc) {
    return doc.token === filters.token;
  }
  if (indexName === "by_normalized_email" && "normalizedEmail" in doc) {
    return doc.normalizedEmail === filters.normalizedEmail;
  }
  if (indexName === "by_type_and_channel" && "type" in doc && "channel" in doc) {
    return doc.type === filters.type && doc.channel === filters.channel;
  }
  return false;
}

type MockCollections = {
  groups: GroupDoc[];
  users: UserDoc[];
  groupMembers: GroupMemberDoc[];
  groupInvitations: GroupInvitationDoc[];
  accountDeletionRequests: AccountDeletionRequestDoc[];
};

function createMockCollections(state: {
  groups?: GroupDoc[];
  users?: UserDoc[];
  groupMembers?: GroupMemberDoc[];
  groupInvitations?: GroupInvitationDoc[];
  accountDeletionRequests?: AccountDeletionRequestDoc[];
}): MockCollections {
  const collections = {
    groups: [...(state.groups ?? [])],
    users: [...(state.users ?? [])],
    groupMembers: [...(state.groupMembers ?? [])],
    groupInvitations: [...(state.groupInvitations ?? [])],
    accountDeletionRequests: [...(state.accountDeletionRequests ?? [])],
  };
  const groupIds = new Set<Id<"groups">>([
    ...collections.groupMembers.map((m) => m.groupId),
    ...collections.groupInvitations.map((i) => i.groupId),
  ]);
  for (const groupId of groupIds) {
    if (!collections.groups.some((g) => g._id === groupId)) {
      collections.groups.push({
        _id: groupId,
        name: "Test Group",
        createdAt: 1000,
        updatedAt: 1000,
      });
    }
  }
  return collections;
}

function createMockCrud(collections: MockCollections) {
  const { groups, users, groupMembers, groupInvitations, accountDeletionRequests } = collections;
  const insert = vi.fn(async (tableName: string, doc: Record<string, unknown>) => {
    const id = `${tableName}-${insert.mock.calls.length}` as Id<
      | "groups"
      | "users"
      | "groupMembers"
      | "groupInvitations"
      | "accountDeletionRequests"
      | "managementAuditLogs"
      | "transactionalEmailJobs"
    >;
    const created = { _id: id, _creationTime: Date.now(), ...doc } as never;
    if (tableName === "groups") groups.push(created as GroupDoc);
    if (tableName === "users") users.push(created as UserDoc);
    if (tableName === "groupMembers") groupMembers.push(created as GroupMemberDoc);
    if (tableName === "groupInvitations") groupInvitations.push(created as GroupInvitationDoc);
    if (tableName === "accountDeletionRequests")
      accountDeletionRequests.push(created as AccountDeletionRequestDoc);
    return id;
  });

  const patch = vi.fn(async (id: string, patchDoc: Record<string, unknown>) => {
    const allDocs = [groups, users, groupMembers, groupInvitations, accountDeletionRequests];
    for (const docs of allDocs) {
      const doc = docs.find((item) => item._id === id);
      if (doc) {
        Object.assign(doc, patchDoc);
        return;
      }
    }
  });

  const remove = vi.fn(async (id: string) => {
    const docs = [groups, users, groupMembers, groupInvitations, accountDeletionRequests];
    for (const list of docs) {
      const index = list.findIndex((item) => item._id === id);
      if (index >= 0) {
        list.splice(index, 1);
        return;
      }
    }
  });

  const get = vi.fn(async (id: string) => {
    return (
      [...groups, ...users, ...groupMembers, ...groupInvitations, ...accountDeletionRequests].find(
        (doc) => doc._id === id,
      ) ?? null
    );
  });
  return { get, insert, patch, remove };
}

function isSupportedMockIndex(tableName: string, indexName: string): boolean {
  if (indexName.startsWith("by_group_id")) {
    return true;
  }
  if (tableName === "users") {
    return indexName === "by_token_identifier" || indexName === "by_email";
  }
  if (tableName === "groupMembers") {
    return (
      indexName === "by_user_id" ||
      indexName === "by_user_id_and_role" ||
      indexName === "by_group_id" ||
      indexName === "by_group_id_and_role" ||
      indexName === "by_group_id_and_user_id"
    );
  }
  if (tableName === "groupInvitations") {
    return (
      indexName === "by_token" ||
      indexName === "by_group_id_and_email" ||
      indexName === "by_group_id_and_status"
    );
  }
  if (tableName === "accountDeletionRequests") {
    return indexName === "by_user_id";
  }
  if (tableName === "transactionalEmailJobs") {
    return indexName === "by_business_dedupe_key";
  }
  if (tableName === "emailSuppressions") {
    return indexName === "by_normalized_email";
  }
  if (tableName === "notificationSettings") {
    return indexName === "by_type_and_channel";
  }
  if (tableName === "systemAdminAuditLogs") {
    return indexName === "by_source_group_id_and_target_user_id_and_action_and_result";
  }
  return false;
}

function selectMockSource(collections: MockCollections, tableName: string) {
  return tableName === "groups"
    ? collections.groups
    : tableName === "users"
      ? collections.users
      : tableName === "groupMembers"
        ? collections.groupMembers
        : tableName === "groupInvitations"
          ? collections.groupInvitations
          : tableName === "accountDeletionRequests"
            ? collections.accountDeletionRequests
            : [];
}

function createIndexedQueryResult<T extends object>(docs: T[]) {
  return {
    collect: vi.fn(async () => docs),
    order: vi.fn((direction: "asc" | "desc") => ({
      take: vi.fn(async (count: number) => {
        const sorted = [...docs].sort(
          (a, b) =>
            ((a as { _creationTime?: number })._creationTime ?? 0) -
            ((b as { _creationTime?: number })._creationTime ?? 0),
        );
        return (direction === "desc" ? sorted.reverse() : sorted).slice(0, count);
      }),
    })),
    unique: vi.fn(async () => {
      if (docs.length > 1) {
        throw new Error(`Mock unique() received ${docs.length} documents`);
      }
      return docs[0] ?? null;
    }),
    take: vi.fn(async (count?: number) =>
      typeof count === "number" ? docs.slice(0, count) : docs,
    ),
  };
}

function createMockQuery(collections: MockCollections) {
  return vi.fn((tableName: string) => ({
    withIndex: vi.fn((indexName: string, builder: (q: unknown) => unknown) => {
      const filters: Record<string, unknown> = {};
      const q = {
        eq: vi.fn((field: string, value: unknown) => {
          filters[field] = value;
          return q;
        }),
        gte: vi.fn(() => q),
        lt: vi.fn(() => q),
      };
      builder(q);
      if (!isSupportedMockIndex(tableName, indexName)) {
        throw new Error(`Unsupported mock index: ${tableName}.${indexName}`);
      }
      const docs = selectMockSource(collections, tableName).filter((doc) =>
        matchesIndexedDoc(doc as unknown as Record<string, unknown>, indexName, filters),
      );
      return createIndexedQueryResult(docs);
    }),
  }));
}

export function createMockDb(state: {
  groups?: GroupDoc[];
  users?: UserDoc[];
  groupMembers?: GroupMemberDoc[];
  groupInvitations?: GroupInvitationDoc[];
  accountDeletionRequests?: AccountDeletionRequestDoc[];
}) {
  const collections = createMockCollections(state);
  const { get, insert, patch, remove } = createMockCrud(collections);
  const query = createMockQuery(collections);

  return {
    auth: {
      getUserIdentity: vi.fn(),
    },
    storage: {
      delete: vi.fn(async () => undefined),
    },
    scheduler: {
      runAfter: vi.fn(async () => undefined),
    },
    db: {
      get,
      insert,
      patch,
      delete: remove,
      query,
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any as MutationCtx & QueryCtx;
}
