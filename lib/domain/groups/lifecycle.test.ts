import { describe, expect, it } from "vitest";
import {
  assertGroupNotDeleted,
  isGroupDeleted,
  isGroupOperable,
  resolveGroupLifecycleStatus,
} from "./lifecycle";

describe("isGroupDeleted", () => {
  it.each([
    ["active", false],
    ["deleting", true],
    ["deleted", true],
    ["archived", true],
    [undefined, false],
  ] as const)("status=%s の場合 isGroupDeleted=%s", (status, expected) => {
    expect(isGroupDeleted({ status })).toBe(expected);
  });
});

describe("isGroupOperable", () => {
  it.each([
    ["active", true],
    ["deleting", false],
    ["deleted", false],
    ["archived", false],
    [undefined, true],
  ] as const)("status=%s の場合 isGroupOperable=%s", (status, expected) => {
    expect(isGroupOperable({ status })).toBe(expected);
  });
});

describe("resolveGroupLifecycleStatus", () => {
  it.each([
    ["active", "active"],
    ["deleting", "deleting"],
    ["deleted", "deleted"],
    ["archived", "archived"],
    [undefined, "active"],
  ] as const)("status=%s は %s として扱う", (status, expected) => {
    expect(resolveGroupLifecycleStatus({ status })).toBe(expected);
  });
});

describe("assertGroupNotDeleted", () => {
  it("active なら成功", () => {
    expect(assertGroupNotDeleted({ status: "active" })).toEqual({ success: true });
  });

  it("deleted なら失敗", () => {
    expect(assertGroupNotDeleted({ status: "deleted" })).toEqual({
      success: false,
      error: "group_deleted",
    });
  });
});
