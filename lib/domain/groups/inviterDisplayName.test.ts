import { describe, expect, it } from "vitest";
import { resolveGroupInvitationInviterName } from "./inviterDisplayName";

describe("resolveGroupInvitationInviterName", () => {
  it("実名の表示名はtrimして返す", () => {
    expect(
      resolveGroupInvitationInviterName({
        displayName: "  佐藤 太郎  ",
        email: "owner@example.test",
      }),
    ).toBe("佐藤 太郎");
  });

  it.each([
    { displayName: undefined, email: "owner@example.test" },
    { displayName: "   ", email: "owner@example.test" },
    { displayName: " Owner@Example.Test ", email: "owner@example.test" },
    { displayName: "someone-else@example.test", email: "owner@example.test" },
  ])("メールアドレス由来またはメールアドレス形式の表示名は送らない: %o", (args) => {
    expect(resolveGroupInvitationInviterName(args)).toBeUndefined();
  });

  it("@を含んでもメールアドレス形式でない表示名は送る", () => {
    expect(
      resolveGroupInvitationInviterName({
        displayName: "佐藤@自宅",
        email: "owner@example.test",
      }),
    ).toBe("佐藤@自宅");
  });
});
