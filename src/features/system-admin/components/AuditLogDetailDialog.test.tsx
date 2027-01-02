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
});
