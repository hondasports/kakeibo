import { describe, expect, it } from "vitest";
import {
  MAX_SAVED_SEARCH_NAME_LENGTH,
  MAX_SEARCH_QUERY_LENGTH,
  normalizeSavedSearchName,
  normalizeSavedSearchQuery,
  SavedExpenseSearchError,
  toSavedExpenseSearchView,
} from "./savedExpenseSearch";

describe("normalizeSavedSearchQuery", () => {
  it("前後空白を除いた query を返す（空文字も許可する）", () => {
    expect(normalizeSavedSearchQuery("  q=coffee&type=expense  ")).toBe("q=coffee&type=expense");
    expect(normalizeSavedSearchQuery("   ")).toBe("");
  });

  it("最大文字数ちょうどを受け入れ、超過時は拒否する", () => {
    const atLimit = "a".repeat(MAX_SEARCH_QUERY_LENGTH);
    expect(normalizeSavedSearchQuery(` ${atLimit} `)).toBe(atLimit);

    const overLimit = "a".repeat(MAX_SEARCH_QUERY_LENGTH + 1);
    expect(() => normalizeSavedSearchQuery(overLimit)).toThrow(SavedExpenseSearchError);
    expect(() => normalizeSavedSearchQuery(overLimit)).toThrow("検索条件が長すぎます");
  });
});

describe("normalizeSavedSearchName", () => {
  it("前後空白を除いた名前を返す", () => {
    expect(normalizeSavedSearchName("  今月の食費  ")).toBe("今月の食費");
  });

  it("最大文字数ちょうどを受け入れ、超過時は拒否する", () => {
    const atLimit = "あ".repeat(MAX_SAVED_SEARCH_NAME_LENGTH);
    expect(normalizeSavedSearchName(` ${atLimit} `)).toBe(atLimit);

    const overLimit = "あ".repeat(MAX_SAVED_SEARCH_NAME_LENGTH + 1);
    expect(() => normalizeSavedSearchName(overLimit)).toThrow(SavedExpenseSearchError);
    expect(() => normalizeSavedSearchName(overLimit)).toThrow(
      `名前は${MAX_SAVED_SEARCH_NAME_LENGTH}文字以内で入力してください`,
    );
  });

  it.each(["", "   ", "\t\n"])("空文字または空白のみ (%j) を拒否する", (name) => {
    expect(() => normalizeSavedSearchName(name)).toThrow(SavedExpenseSearchError);
    expect(() => normalizeSavedSearchName(name)).toThrow("名前を入力してください");
  });
});

describe("toSavedExpenseSearchView", () => {
  it("userId・groupId・kind を除外し、name がある場合は含める", () => {
    const view = toSavedExpenseSearchView({
      id: "search-1",
      userId: "secret-user",
      groupId: "secret-group",
      kind: "saved",
      name: "今月の食費",
      query: "type=expense",
      createdAt: 100,
      updatedAt: 200,
    });

    expect(view).toEqual({
      id: "search-1",
      name: "今月の食費",
      query: "type=expense",
      createdAt: 100,
      updatedAt: 200,
    });
    expect("userId" in view).toBe(false);
    expect("groupId" in view).toBe(false);
    expect("kind" in view).toBe(false);
  });

  it("name が未設定の場合は name キーを含めない", () => {
    const view = toSavedExpenseSearchView({
      id: "search-2",
      userId: "secret-user",
      groupId: "secret-group",
      kind: "recent",
      query: "type=income",
      createdAt: 100,
      updatedAt: 200,
    });

    expect(view).toEqual({
      id: "search-2",
      query: "type=income",
      createdAt: 100,
      updatedAt: 200,
    });
    expect("name" in view).toBe(false);
  });
});
