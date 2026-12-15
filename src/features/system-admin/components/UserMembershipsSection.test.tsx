import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { UserMembershipsSection } from "./UserMembershipsSection";

describe("UserMembershipsSection", () => {
  it("所属グループと候補グループの名前だけをh4にし、識別情報と状態は見出しへ含めない", () => {
    render(
      <MemoryRouter>
        <UserMembershipsSection
          detail={{
            id: "user-1",
            displayName: "ユーザー1",
            userId: "clerk-user-1",
            email: "user@example.com",
            activeGroupId: null,
            environment: "preview",
            memberships: [{ groupId: "group-a", groupName: "家計A", role: "member" }],
            invitations: [],
          }}
          groupQuery=""
          candidates={[
            { id: "group-b", name: "家計B", status: "active", createdAt: 1_700_000_000_000 },
          ]}
          candidatesTruncated={false}
          candidateSearch="idle"
          onGroupQueryChange={vi.fn()}
          onSelectSource={vi.fn()}
          onRequestOperation={vi.fn()}
          onRetryCandidateSearch={vi.fn()}
        />
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { level: 4, name: "家計A" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 4, name: /group-a/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 4, name: /メンバー/ })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 4, name: "家計B" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 4, name: /group-b/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 4, name: /有効/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "activeに設定" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "このグループに追加" })).toBeEnabled();
  });
});
