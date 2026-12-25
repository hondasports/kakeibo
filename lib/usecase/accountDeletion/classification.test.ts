import { describe, expect, it, vi } from "vitest";
import type {
  GroupMembershipReadRepository,
  GroupMembershipRepository,
} from "../../domain/groups/groupMembershipRepository";
import type { GroupMemberRecord } from "../../domain/groups/groupMember";
import type { GroupReadRepository } from "../../domain/groups/groupRepository";
import {
  deleteOrphanedGroupMemberships,
  loadAccountDeletionClassification,
} from "./classification";

function membership(overrides: Partial<GroupMemberRecord>): GroupMemberRecord {
  return {
    id: "membership-1",
    groupId: "group-1",
    userId: "user-001",
    role: "member",
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

describe("loadAccountDeletionClassification", () => {
  it("削除済みグループへの membership を回収対象にし、有効な共有グループは離脱として分類する", async () => {
    const orphanMembership = membership({
      id: "membership-orphan",
      groupId: "group-deleted",
      role: "owner",
    });
    const activeMembership = membership({
      id: "membership-active",
      groupId: "group-active",
    });
    const ownerMembership = membership({
      id: "membership-owner",
      groupId: "group-active",
      userId: "owner-001",
      role: "owner",
    });
    const listByUser = vi.fn(async (_userId: string, limit?: number) => {
      expect(limit).toBeLessThanOrEqual(10_000);
      return [orphanMembership, activeMembership];
    });
    const listByGroup = vi.fn(async (groupId: string) =>
      groupId === "group-active" ? [activeMembership, ownerMembership] : [],
    );
    const deps = {
      memberships: { listByUser, listByGroup } as unknown as GroupMembershipReadRepository,
      groups: {
        get: vi.fn(async (groupId: string) =>
          groupId === "group-active"
            ? {
                id: groupId,
                name: "共有家計",
                createdAt: 1,
                updatedAt: 1,
              }
            : null,
        ),
      } as GroupReadRepository,
    };

    const result = await loadAccountDeletionClassification(deps, "user-001");

    expect(result.classification.groupsToLeave).toMatchObject([
      { groupId: "group-active", groupName: "共有家計", role: "member" },
    ]);
    expect(result.orphanMemberships).toEqual([orphanMembership]);
  });
});

describe("deleteOrphanedGroupMemberships", () => {
  it("孤立 membership だけを削除する", async () => {
    const deleteMock = vi.fn().mockResolvedValue(undefined);

    await deleteOrphanedGroupMemberships(
      { memberships: { delete: deleteMock } as unknown as GroupMembershipRepository },
      [{ id: "membership-orphan" }],
    );

    expect(deleteMock).toHaveBeenCalledOnce();
    expect(deleteMock).toHaveBeenCalledWith("membership-orphan");
  });
});
