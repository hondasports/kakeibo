import { screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/render";
import type { SystemAdminAuditItem } from "../types";
import { AuditLogDetailDialog } from "./AuditLogDetailDialog";

const baseItem: SystemAdminAuditItem = {
  id: "audit-1",
  action: "system_admin_service_invitation_revoked",
  actorType: "system_admin",
  actorDisplayName: "管理者",
  result: "success",
  createdAt: 1_700_000_000_000,
};

function renderDialog(item: Partial<SystemAdminAuditItem>) {
  renderWithProviders(
    <AuditLogDetailDialog
      formatAction={() => "システム招待の取り消し"}
      onClose={vi.fn()}
      selected={{ ...baseItem, ...item }}
    />,
  );
}

describe("AuditLogDetailDialog", () => {
  it("伏せた招待先とあわせて対象のIDを示し、元の招待をたどれるようにする", () => {
    renderDialog({ targetDisplayName: "t***@example.com", targetId: "inv_1" });
    expect(screen.getByText("対象: t***@example.com")).toBeInTheDocument();
    expect(screen.getByText("対象のID: inv_1")).toBeInTheDocument();
  });

  it("対象の欄にIDを出しているときは、同じIDを重ねて出さない", () => {
    renderDialog({ targetId: "inv_1" });
    expect(screen.getByText("対象: inv_1")).toBeInTheDocument();
    expect(screen.queryByText(/対象のID/)).not.toBeInTheDocument();
  });

  it("人が対象の操作では、本人のIDを示し、グループなど別の対象のIDと取り違えさせない", () => {
    renderDialog({
      action: "system_admin_group_role_changed",
      targetDisplayName: "t***@example.com",
      targetUserId: "user-1",
      targetId: "group-1",
    });
    expect(screen.getByText("対象ユーザーのID: user-1")).toBeInTheDocument();
    expect(screen.getByText("対象グループのID: group-1")).toBeInTheDocument();
    expect(screen.queryByText(/対象のID/)).not.toBeInTheDocument();
  });

  it("対象のIDが本人のIDと同じ操作では、グループのIDとして重ねて出さない", () => {
    renderDialog({
      action: "system_admin_user_viewed",
      targetDisplayName: "佐藤",
      targetUserId: "user-1",
      targetId: "user-1",
    });
    expect(screen.getByText("対象ユーザーのID: user-1")).toBeInTheDocument();
    expect(screen.queryByText(/対象グループのID/)).not.toBeInTheDocument();
  });

  it("移動元ユーザーも、伏せた表示名とあわせてIDを示す", () => {
    renderDialog({
      targetUserId: "user-1",
      sourceUserId: "user-2",
      sourceUserDisplayName: "h***@example.com",
    });
    expect(screen.getByText("移動元ユーザー: h***@example.com")).toBeInTheDocument();
    expect(screen.getByText("移動元ユーザーのID: user-2")).toBeInTheDocument();
    expect(screen.queryByText(/対象ユーザーのID/)).not.toBeInTheDocument();
  });
});
