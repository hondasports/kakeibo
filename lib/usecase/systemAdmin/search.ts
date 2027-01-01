/**
 * systemAdmin 検索・詳細参照ユースケース（internalMutation 群の実体）。
 * 検索語の正規化・監査記録（クエリハッシュ）・DETAIL_LIST_LIMIT+1 打ち切りを維持する。
 */
import { ConvexError } from "convex/values";
import {
  DETAIL_LIST_LIMIT,
  groupAuditQueryType,
  hashSearchQuery,
  isValidSearchPageSize,
  normalizeSystemAdminSearchQuery,
  resolveSystemAdminSearchEnvironment,
  userAuditQueryType,
  type GroupSearchType,
  type SearchAuditQueryType,
  type UserSearchType,
} from "../../domain/systemAdmin/searchQuery";
import type { AppEnvironment } from "../../domain/systemAdmin/environment";
import type { PaginatedResult, PaginationOpts } from "../../domain/pagination";
import type { GroupUserRecord } from "../../domain/groups/groupUser";
import type { GroupRecord } from "../../domain/groups/group";
import { resolveGroupLifecycleStatus } from "../../domain/groups/lifecycle";
import type { GroupMemberRecord } from "../../domain/groups/groupMember";
import type { GroupInvitationRecord } from "../../domain/groups/groupInvitation";
import type { SystemAdminMutationDeps } from "./deps";
import { requireSystemAdminActor } from "./actor";

function getSystemAdminEnvironment(): AppEnvironment {
  const result = resolveSystemAdminSearchEnvironment(process.env.APP_DISPLAY_ENV);
  if (!result.success) throw new ConvexError("APP_DISPLAY_ENVが正しく設定されていません");
  return result.environment;
}

function validatePagination(numItems: number) {
  if (!isValidSearchPageSize(numItems)) {
    throw new ConvexError("ページ件数は1〜100件で指定してください");
  }
}

function normalizeQueryOrThrow(query: string) {
  const { value, tooLong } = normalizeSystemAdminSearchQuery(query);
  if (tooLong) throw new ConvexError("検索語は200文字以内で入力してください");
  return value;
}

function mapUser(user: GroupUserRecord) {
  return {
    id: user.docId,
    userId: user.userId,
    displayName: user.displayName,
    email: user.email ?? null,
    activeGroupId: user.activeGroupId ?? null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function mapGroup(group: GroupRecord) {
  return {
    id: group.id,
    name: group.name,
    status: resolveGroupLifecycleStatus(group),
    createdAt: group.createdAt,
    updatedAt: group.updatedAt,
  };
}

type SearchDeps = Pick<
  SystemAdminMutationDeps,
  "admins" | "users" | "search" | "auditLogs" | "groups"
>;

type SearchAuditAction =
  | "system_admin_user_searched"
  | "system_admin_group_searched"
  | "system_admin_user_viewed"
  | "system_admin_group_viewed";

async function insertSearchAudit(
  deps: Pick<SearchDeps, "auditLogs">,
  args: {
    action: SearchAuditAction;
    actorUserId: string;
    targetKind: "user" | "group";
    targetId?: string;
    queryType?: SearchAuditQueryType;
    queryHash?: string;
    resultCount?: number;
  },
) {
  await deps.auditLogs.insert({
    action: args.action,
    actorType: "system_admin",
    actorUserId: args.actorUserId,
    targetKind: args.targetKind,
    ...(args.targetKind === "user" && args.targetId ? { targetUserId: args.targetId } : {}),
    ...(args.targetId ? { targetId: args.targetId } : {}),
    ...(args.queryType ? { queryType: args.queryType } : {}),
    ...(args.queryHash ? { queryHash: args.queryHash } : {}),
    ...(args.resultCount !== undefined ? { resultCount: args.resultCount } : {}),
    createdAt: Date.now(),
  });
}

function toPageShape<T, R>(page: PaginatedResult<T>, map: (item: T) => R) {
  return { continueCursor: page.continueCursor, isDone: page.isDone, page: page.page.map(map) };
}

export async function searchUsersData(
  deps: SearchDeps,
  args: {
    tokenIdentifier: string;
    queryType: UserSearchType;
    query: string;
    paginationOpts: PaginationOpts;
  },
) {
  const { user } = await requireSystemAdminActor(deps, args.tokenIdentifier);
  validatePagination(args.paginationOpts.numItems);
  const searchQuery = normalizeQueryOrThrow(args.query);
  const result =
    searchQuery.length === 0
      ? await deps.search.paginateUsersByCreatedAt(args.paginationOpts)
      : args.queryType === "displayName"
        ? await deps.search.searchUsersByDisplayName(searchQuery, args.paginationOpts)
        : args.queryType === "email"
          ? await deps.search.searchUsersByEmail(searchQuery.toLowerCase(), args.paginationOpts)
          : await deps.search.paginateUsersByUserId(searchQuery, args.paginationOpts);
  const response = {
    environment: getSystemAdminEnvironment(),
    ...toPageShape(result, mapUser),
  };
  await insertSearchAudit(deps, {
    action: "system_admin_user_searched",
    actorUserId: user.docId,
    targetKind: "user",
    queryType: userAuditQueryType(args.queryType),
    queryHash: await hashSearchQuery(args.query),
    resultCount: response.page.length,
  });
  return response;
}

async function runGroupSearch(
  deps: SearchDeps,
  args: {
    queryType: GroupSearchType;
    query: string;
    paginationOpts: PaginationOpts;
  },
) {
  if (args.query.length === 0) {
    const result = await deps.search.paginateGroupsByCreatedAt(args.paginationOpts);
    return {
      environment: getSystemAdminEnvironment(),
      ...toPageShape(result, mapGroup),
    };
  }
  if (args.queryType === "groupId") {
    const group = await deps.search.getGroupByIdString(args.query);
    return {
      environment: getSystemAdminEnvironment(),
      page: args.paginationOpts.cursor === null && group !== null ? [mapGroup(group)] : [],
      isDone: true,
      continueCursor: args.paginationOpts.cursor ?? "",
    };
  }
  const result = await deps.search.searchGroupsByName(args.query, args.paginationOpts);
  return {
    environment: getSystemAdminEnvironment(),
    ...toPageShape(result, mapGroup),
  };
}

export async function searchGroupsData(
  deps: SearchDeps,
  args: {
    tokenIdentifier: string;
    queryType: GroupSearchType;
    query: string;
    paginationOpts: PaginationOpts;
  },
) {
  const { user } = await requireSystemAdminActor(deps, args.tokenIdentifier);
  validatePagination(args.paginationOpts.numItems);
  const searchQuery = normalizeQueryOrThrow(args.query);
  const response = await runGroupSearch(deps, { ...args, query: searchQuery });
  await insertSearchAudit(deps, {
    action: "system_admin_group_searched",
    actorUserId: user.docId,
    targetKind: "group",
    queryType: groupAuditQueryType(args.queryType),
    queryHash: await hashSearchQuery(args.query),
    resultCount: response.page.length,
  });
  return response;
}

async function loadUserDetailRows(deps: SearchDeps, user: GroupUserRecord) {
  const membershipRows = await deps.search.takeMembershipsByUser(
    user.userId,
    DETAIL_LIST_LIMIT + 1,
  );
  const invitationRows = user.email
    ? await deps.search.takeInvitationsByEmail(user.email, DETAIL_LIST_LIMIT + 1)
    : [];
  return { membershipRows, invitationRows };
}

async function mapUserMembershipsWithGroups(deps: SearchDeps, membershipRows: GroupMemberRecord[]) {
  const memberships = await Promise.all(
    membershipRows.slice(0, DETAIL_LIST_LIMIT).map(async (membership) => {
      const group = await deps.groups.get(membership.groupId);
      return group
        ? {
            groupId: group.id,
            groupName: group.name,
            role: membership.role,
            createdAt: membership.createdAt,
            updatedAt: membership.updatedAt,
          }
        : null;
    }),
  );
  return memberships.filter(
    (membership): membership is NonNullable<typeof membership> => membership !== null,
  );
}

async function mapInvitationsWithGroups(deps: SearchDeps, invitationRows: GroupInvitationRecord[]) {
  const invitations = await Promise.all(
    invitationRows.slice(0, DETAIL_LIST_LIMIT).map(async (invitation) => {
      const group = await deps.groups.get(invitation.groupId);
      return group
        ? {
            id: invitation.id,
            groupId: group.id,
            groupName: group.name,
            status: invitation.status,
            createdAt: invitation.createdAt,
            updatedAt: invitation.updatedAt,
          }
        : null;
    }),
  );
  return invitations.filter(
    (invitation): invitation is NonNullable<typeof invitation> => invitation !== null,
  );
}

async function buildUserDetailResponse(
  deps: SearchDeps,
  user: GroupUserRecord,
  membershipRows: GroupMemberRecord[],
  invitationRows: GroupInvitationRecord[],
) {
  return {
    ...mapUser(user),
    environment: getSystemAdminEnvironment(),
    memberships: await mapUserMembershipsWithGroups(deps, membershipRows),
    invitations: await mapInvitationsWithGroups(deps, invitationRows),
    membershipsTruncated: membershipRows.length > DETAIL_LIST_LIMIT,
    invitationsTruncated: invitationRows.length > DETAIL_LIST_LIMIT,
  };
}

export async function getUserDetailData(
  deps: SearchDeps,
  args: { tokenIdentifier: string; userId: string },
) {
  const { user: actorUser } = await requireSystemAdminActor(deps, args.tokenIdentifier);
  const user = await deps.search.getUserByDocId(args.userId);
  if (user === null) {
    await insertSearchAudit(deps, {
      action: "system_admin_user_viewed",
      actorUserId: actorUser.docId,
      targetKind: "user",
      targetId: args.userId,
      resultCount: 0,
    });
    return null;
  }
  const { membershipRows, invitationRows } = await loadUserDetailRows(deps, user);
  const response = await buildUserDetailResponse(deps, user, membershipRows, invitationRows);
  await insertSearchAudit(deps, {
    action: "system_admin_user_viewed",
    actorUserId: actorUser.docId,
    targetKind: "user",
    targetId: args.userId,
    resultCount: 1,
  });
  return response;
}

async function mapGroupMembersWithUsers(deps: SearchDeps, memberRows: GroupMemberRecord[]) {
  return Promise.all(
    memberRows.slice(0, DETAIL_LIST_LIMIT).map(async (membership) => {
      const user = await deps.search.findUserByUserId(membership.userId);
      return {
        userDocumentId: user?.docId ?? null,
        userId: membership.userId,
        displayName: user?.displayName ?? null,
        email: user?.email ?? null,
        role: membership.role,
        createdAt: membership.createdAt,
        updatedAt: membership.updatedAt,
      };
    }),
  );
}

function mapGroupDetailInvitations(invitationRows: GroupInvitationRecord[]) {
  return invitationRows.slice(0, DETAIL_LIST_LIMIT).map((invitation) => ({
    id: invitation.id,
    email: invitation.email,
    status: invitation.status,
    createdAt: invitation.createdAt,
    updatedAt: invitation.updatedAt,
  }));
}

export async function getGroupDetailData(
  deps: SearchDeps,
  args: { tokenIdentifier: string; groupId: string },
) {
  const { user: actorUser } = await requireSystemAdminActor(deps, args.tokenIdentifier);
  const group = await deps.groups.get(args.groupId);
  if (group === null) {
    await insertSearchAudit(deps, {
      action: "system_admin_group_viewed",
      actorUserId: actorUser.docId,
      targetKind: "group",
      targetId: args.groupId,
      resultCount: 0,
    });
    return null;
  }
  const memberRows = await deps.search.takeMembershipsByGroup(args.groupId, DETAIL_LIST_LIMIT + 1);
  const invitationRows = await deps.search.takeInvitationsByGroup(
    args.groupId,
    DETAIL_LIST_LIMIT + 1,
  );
  const response = {
    ...mapGroup(group),
    environment: getSystemAdminEnvironment(),
    members: await mapGroupMembersWithUsers(deps, memberRows),
    invitations: mapGroupDetailInvitations(invitationRows),
    membersTruncated: memberRows.length > DETAIL_LIST_LIMIT,
    invitationsTruncated: invitationRows.length > DETAIL_LIST_LIMIT,
  };
  await insertSearchAudit(deps, {
    action: "system_admin_group_viewed",
    actorUserId: actorUser.docId,
    targetKind: "group",
    targetId: args.groupId,
    resultCount: 1,
  });
  return response;
}
