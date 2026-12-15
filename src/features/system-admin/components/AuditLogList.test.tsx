import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { renderWithProviders } from "../../../test/render";
import type { SystemAdminAuditItem } from "../types";
import { AuditLogList } from "./AuditLogList";

const auditItem: SystemAdminAuditItem = {
  id: "audit-1",
  action: "system_admin_user_viewed",
  actorType: "system_admin",
  actorDisplayName: "管理者",
  targetDisplayName: "対象ユーザー",
  result: "success",
  createdAt: 1_700_000_000_000,
};

function renderAuditLogList(onSelect = vi.fn()) {
  const utils = renderWithProviders(
    <AuditLogList
      formatAction={() => "ユーザー詳細の閲覧"}
      hasFilter={false}
      logs={{ page: [auditItem], isDone: true, continueCursor: "" }}
      onLoadMore={vi.fn()}
      onSelect={onSelect}
    />,
  );
  return { onSelect, ...utils };
}

describe("AuditLogList", () => {
  it("監査ログをネイティブbuttonを持つ台帳行のlistで示し、枠付きPaperで囲わない", () => {
    const { container } = renderAuditLogList();

    const list = screen.getByRole("list", { name: "監査ログ一覧" });
    const row = within(list).getByRole("listitem");
    expect(
      within(row).getByRole("heading", { level: 4, name: "ユーザー詳細の閲覧" }),
    ).toBeInTheDocument();
    expect(within(row).getByRole("button", { name: /ユーザー詳細の閲覧/ })).toBeInTheDocument();
    expect(container.querySelector(".MuiPaper-root:not(.MuiAlert-root)")).toBeNull();
  });

  it("行のbuttonから詳細選択を呼ぶ", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    renderAuditLogList(onSelect);

    await user.click(screen.getByRole("button", { name: /ユーザー詳細の閲覧/ }));

    expect(onSelect).toHaveBeenCalledWith(auditItem);
  });
});
