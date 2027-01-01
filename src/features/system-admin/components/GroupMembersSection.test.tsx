import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { DETAIL_LIST_LIMIT } from "../../../../lib/domain/systemAdmin/searchQuery";
import { collectEmotionDeclarations } from "../../../test/cssText";
import type { GroupDetail } from "../hooks/useSystemAdminGroupDetail";
import { GroupMembersSection } from "./GroupMembersSection";

const baseDetail: GroupDetail = {
  name: "家計A",
  id: "group-1",
  status: "active",
  environment: "preview",
  members: [
    {
      userDocumentId: "u1",
      userId: "user-1",
      displayName: "ユーザー1",
      email: "u1@example.com",
      role: "owner",
    },
  ],
  invitations: [],
};

function renderSection(detail: GroupDetail) {
  return render(
    <MemoryRouter>
      <GroupMembersSection
        detail={detail}
        stale={false}
        ownerless={false}
        ownerCount={1}
        roleTarget={null}
        roleOperation={null}
        roleSource={null}
        onRequestRemove={vi.fn()}
        onRequestRoleChange={vi.fn()}
        onSelectRoleSource={vi.fn()}
        onCancelRoleOperation={vi.fn()}
      />
    </MemoryRouter>,
  );
}

describe("GroupMembersSection", () => {
  it("メンバー行の主題だけをh4にし、emailとロールは見出しへ含めない", () => {
    renderSection(baseDetail);

    expect(screen.getByRole("heading", { level: 4, name: "ユーザー1" })).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { level: 4, name: /u1@example\.com/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 4, name: /オーナー/ })).not.toBeInTheDocument();
  });

  it("打ち切り時は実際の取得上限（DETAIL_LIST_LIMIT=50）を警告に表示する", () => {
    renderSection({ ...baseDetail, membersTruncated: true });
    expect(
      screen.getByText(`上限${DETAIL_LIST_LIMIT}件まで表示しています`, { exact: false }),
    ).toBeInTheDocument();
    expect(screen.getByText(/上限50件まで表示しています/)).toBeInTheDocument();
  });

  it("未打ち切りでは警告を出さない", () => {
    renderSection(baseDetail);
    expect(screen.queryByText(/上限.*件まで表示しています/)).not.toBeInTheDocument();
  });

  it("空のときは破線の空状態で案内する", () => {
    renderSection({ ...baseDetail, members: [] });

    const message = screen.getByText("所属メンバーはいません。");
    const emptyState = message.parentElement;
    expect(emptyState).not.toBeNull();
    expect(collectEmotionDeclarations(emptyState as Element)).toMatch(/border:\s*1px\s+dashed/);
  });

  it("表示名とメールアドレスがあれば、見出しに表示名、別の行にメールアドレスとロールを表示する", () => {
    renderSection(baseDetail);

    expect(screen.getByText("u1@example.com / オーナー")).toBeInTheDocument();
  });

  it("表示名が無ければメールアドレスを見出しにし、同じメールアドレスを別の行に重ねない", () => {
    renderSection({
      ...baseDetail,
      members: [{ ...baseDetail.members[0], displayName: null }],
    });

    expect(screen.getByRole("heading", { level: 4, name: "u1@example.com" })).toBeInTheDocument();
    expect(screen.getByText("オーナー")).toBeInTheDocument();
    expect(screen.queryByText(/u1@example\.com \//)).not.toBeInTheDocument();
  });

  it("表示名もメールアドレスも無ければ既定のラベルとメール未登録を表示する", () => {
    renderSection({
      ...baseDetail,
      members: [{ ...baseDetail.members[0], displayName: null, email: null }],
    });

    expect(screen.getByRole("heading", { level: 4, name: "ユーザー" })).toBeInTheDocument();
    expect(screen.getByText("email未登録 / オーナー")).toBeInTheDocument();
  });
});
