import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { UserInvitationsSection } from "./UserInvitationsSection";

describe("UserInvitationsSection", () => {
  it("招待先グループ名だけをh4にし、groupIdと状態は見出しへ含めない", () => {
    render(
      <UserInvitationsSection
        invitations={[{ groupId: "group-1", groupName: "家計A", status: "pending" }]}
      />,
    );

    expect(screen.getByRole("heading", { level: 4, name: "家計A" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 4, name: /group-1/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 4, name: /保留中/ })).not.toBeInTheDocument();
  });
});
