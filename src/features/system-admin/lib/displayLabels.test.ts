import { describe, expect, it } from "vitest";
import { GROUP_DELETION_JOB_STATUSES } from "../../../../lib/domain/groupDeletion/groupDeletionJob";
import {
  formatGroupRoleLabel,
  GROUP_MEMBERSHIP_STATUSES,
  GROUP_ROLES,
} from "../../../../lib/domain/groups/role";
import { SYSTEM_ADMIN_STATUSES } from "../../../../lib/domain/systemAdmin/systemAdminStore";
import {
  deletionJobStatusLabels,
  displayLabel,
  groupRoleLabels,
  membershipStatusLabels,
  systemAdminStatusLabels,
} from "./displayLabels";

describe("管理画面の内部値ラベル", () => {
  it("role のラベルはドメインの formatGroupRoleLabel と一致する", () => {
    for (const role of GROUP_ROLES) {
      expect(displayLabel(groupRoleLabels, role)).toBe(formatGroupRoleLabel(role));
    }
  });

  it("ドメインの値すべてに文言があり、文言は変わっていない", () => {
    expect(Object.keys(systemAdminStatusLabels)).toEqual([...SYSTEM_ADMIN_STATUSES]);
    expect(Object.keys(deletionJobStatusLabels)).toEqual([...GROUP_DELETION_JOB_STATUSES]);
    expect(Object.keys(membershipStatusLabels).toSorted()).toEqual(
      [...GROUP_MEMBERSHIP_STATUSES].toSorted(),
    );
    expect(groupRoleLabels).toEqual({ owner: "オーナー", member: "メンバー" });
    expect(systemAdminStatusLabels).toEqual({ active: "有効", revoked: "剥奪済み" });
    expect(deletionJobStatusLabels).toEqual({
      requested: "受付済み",
      running: "実行中",
      retry_wait: "再試行待ち",
      failed: "失敗",
      completed: "完了",
    });
    expect(membershipStatusLabels).toEqual({ none: "なし", owner: "オーナー", member: "メンバー" });
  });

  it("未知の値は raw のまま返す", () => {
    expect(displayLabel(groupRoleLabels, "unknown_role")).toBe("unknown_role");
    expect(displayLabel(systemAdminStatusLabels, "suspended")).toBe("suspended");
  });
});
