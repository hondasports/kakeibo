import { describe, expect, it } from "vitest";
import { resolveDisplayName, resolveUserDisplayLabel } from "./displayName";

describe("resolveDisplayName", () => {
  it("identity.name があれば優先して返す", () => {
    expect(
      resolveDisplayName({
        name: "  Taro  ",
        email: "taro@example.com",
        existingDisplayName: "Old",
      }),
    ).toBe("Taro");
  });

  it("name が空・undefined の場合は既存表示名を使う", () => {
    expect(resolveDisplayName({ existingDisplayName: "Existing" })).toBe("Existing");
  });

  it("既存表示名が既定値の場合は email を使う", () => {
    expect(resolveDisplayName({ email: "taro@example.com", existingDisplayName: "ユーザー" })).toBe(
      "taro@example.com",
    );
  });

  it("fallback を指定できる", () => {
    expect(resolveDisplayName({ fallback: "Guest" })).toBe("Guest");
    expect(
      resolveDisplayName({ email: "a@b.com", existingDisplayName: "Guest", fallback: "Guest" }),
    ).toBe("a@b.com");
  });

  it("すべて欠けている場合は既定値を返す", () => {
    expect(resolveDisplayName({})).toBe("ユーザー");
  });
});

describe("resolveUserDisplayLabel", () => {
  it("displayNameをtrimして優先する", () => {
    expect(
      resolveUserDisplayLabel({ displayName: "  田中  ", email: "taro@example.com" }, "user-id"),
    ).toBe("田中");
  });

  it("空白だけのdisplayNameならemailをtrimして使う", () => {
    expect(
      resolveUserDisplayLabel({ displayName: "   ", email: "  taro@example.com  " }, "user-id"),
    ).toBe("taro@example.com");
  });

  it("空白だけのemailならfallbackを使う", () => {
    expect(resolveUserDisplayLabel({ displayName: "", email: "   " }, "user-id")).toBe("user-id");
  });

  it("userが無ければfallbackを使う", () => {
    expect(resolveUserDisplayLabel(null, "user-id")).toBe("user-id");
    expect(resolveUserDisplayLabel(undefined, "user-id")).toBe("user-id");
  });
});
