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

function renderAuditLogList(onSelect = vi.fn(), page: SystemAdminAuditItem[] = [auditItem]) {
  const utils = renderWithProviders(
    <AuditLogList
      formatAction={() => "ユーザー詳細の閲覧"}
      hasFilter={false}
      logs={{ page, isDone: true, continueCursor: "" }}
      onLoadMore={vi.fn()}
      onSelect={onSelect}
    />,
  );
  return { onSelect, ...utils };
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function accessibleNameIncluding(...parts: string[]) {
  return new RegExp(parts.map((part) => `(?=.*${escapeRegExp(part)})`).join(""));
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

  it("同じ操作の監査ログでも詳細ボタンの読み上げ名を日時・操作者・対象・結果で区別できる", () => {
    const first = {
      ...auditItem,
      id: "audit-first",
      actorDisplayName: "管理者A",
      targetDisplayName: "対象ユーザーA",
      createdAt: Date.UTC(2023, 10, 15),
    };
    const second = {
      ...auditItem,
      id: "audit-second",
      actorDisplayName: "管理者B",
      targetDisplayName: "対象ユーザーB",
      createdAt: Date.UTC(2023, 10, 16),
    };
    renderAuditLogList(vi.fn(), [first, second]);

    const firstButton = screen.getByRole("button", {
      name: accessibleNameIncluding(
        "ユーザー詳細の閲覧",
        "2023/11/15",
        "管理者A",
        "対象ユーザーA",
        "成功",
      ),
    });
    const secondButton = screen.getByRole("button", {
      name: accessibleNameIncluding(
        "ユーザー詳細の閲覧",
        "2023/11/16",
        "管理者B",
        "対象ユーザーB",
        "成功",
      ),
    });

    expect(firstButton).not.toBe(secondButton);
  });

  it("行のbuttonから詳細選択を呼ぶ", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    renderAuditLogList(onSelect);

    await user.click(screen.getByRole("button", { name: /ユーザー詳細の閲覧/ }));

    expect(onSelect).toHaveBeenCalledWith(auditItem);
  });
});
