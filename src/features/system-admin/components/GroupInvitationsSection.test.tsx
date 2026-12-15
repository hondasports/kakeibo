import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { GroupInvitationsSection } from "./GroupInvitationsSection";

describe("GroupInvitationsSection", () => {
  it("招待メールアドレスだけをh4にし、状態と日時は見出しへ含めない", () => {
    render(
      <GroupInvitationsSection
        invitations={[
          {
            id: "invitation-1",
            email: "invitee@example.com",
            status: "pending",
            createdAt: Date.UTC(2023, 10, 15),
          },
        ]}
        stale={false}
        onRequestRevoke={vi.fn()}
      />,
    );

    expect(
      screen.getByRole("heading", { level: 4, name: "invitee@example.com" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 4, name: /保留中/ })).not.toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { level: 4, name: /2023\/11\/15/ }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "保留中の招待を取り消す" })).toBeEnabled();
  });
});
