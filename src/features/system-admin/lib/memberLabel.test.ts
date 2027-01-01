import { describe, expect, it } from "vitest";
import { resolveMemberEmailDetail, resolveMemberLabel } from "./memberLabel";

describe("resolveMemberLabel", () => {
  it.each([
    [{ displayName: "名前", email: "a@example.test" }, "名前"],
    [{ displayName: null, email: "a@example.test" }, "a@example.test"],
    [{ displayName: "  ", email: " a@example.test " }, "a@example.test"],
    [{ displayName: null, email: null }, "ユーザー"],
    [{ displayName: "", email: "" }, "ユーザー"],
  ])("%j の表示は %s", (user, expected) => {
    expect(resolveMemberLabel(user)).toBe(expected);
  });
});

describe("resolveMemberEmailDetail", () => {
  it.each([
    [{ displayName: "名前", email: "a@example.test" }, "a@example.test"],
    [{ displayName: "名前", email: null }, "email未登録"],
    [{ displayName: null, email: null }, "email未登録"],
    [{ displayName: null, email: "a@example.test" }, null],
    [{ displayName: "a@example.test", email: "a@example.test" }, null],
    [{ displayName: "  ", email: " a@example.test " }, null],
  ])("%j の別行のメールアドレスは %s", (user, expected) => {
    expect(resolveMemberEmailDetail(user)).toBe(expected);
  });
});
