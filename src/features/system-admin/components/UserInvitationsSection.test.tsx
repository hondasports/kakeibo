import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { collectEmotionDeclarations } from "../../../test/cssText";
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

  it("空のときは破線の空状態で案内する", () => {
    render(<UserInvitationsSection invitations={[]} />);

    const message = screen.getByText("招待情報はありません。");
    const emptyState = message.parentElement;
    expect(emptyState).not.toBeNull();
    expect(collectEmotionDeclarations(emptyState as Element)).toMatch(/border:\s*1px\s+dashed/);
  });
});
