import { describe, expect, it } from "vitest";
import {
  createConvexClientError,
  createConvexClientServerError,
} from "../../../test/convexClientError";
import { getConvexErrorMessage } from "./convexError";

const FALLBACK = "保存できませんでした。";

describe("getConvexErrorMessage", () => {
  it("サーバーの日本語の文言だけを返し、関数名・Request ID・スタックを含めない", () => {
    const reason = "保存できる検索条件は20件までです。不要な条件を削除してください。";
    expect(getConvexErrorMessage(createConvexClientError(reason), FALLBACK)).toBe(reason);
  });

  it.each([
    ["英語の文言", createConvexClientError("Category not found")],
    ["空白だけの文言", createConvexClientError("  ")],
    ["文字列でない data", createConvexClientError({ code: "GROUP_MEMBERSHIP_INVARIANT" })],
    ["日本語を含む ConvexError 以外の失敗", createConvexClientServerError("内部の失敗")],
    ["通信などの Error", new Error("network failed")],
    ["Error 以外", "plain failure"],
  ])("%s は既定文言にする", (_label, error) => {
    expect(getConvexErrorMessage(error, FALLBACK)).toBe(FALLBACK);
  });
});
