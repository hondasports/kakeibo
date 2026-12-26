import { describe, expect, it } from "vitest";
import { resolveReceiptChatLabMode } from "./availability";

describe("試作チャットの公開範囲", () => {
  it.each([
    [true, undefined, "live"],
    [false, "preview", "sample"],
    [false, "production", "disabled"],
    [false, undefined, "disabled"],
  ] as const)("開発フラグ %s、Vercel環境 %s では %s", (development, vercelEnvironment, mode) => {
    expect(resolveReceiptChatLabMode(development, vercelEnvironment)).toBe(mode);
  });
});

it("明示したPreviewだけ実AIを使う", () => {
  expect(resolveReceiptChatLabMode(false, "preview", "true")).toBe("live");
  expect(resolveReceiptChatLabMode(false, "preview", "false")).toBe("sample");
  expect(resolveReceiptChatLabMode(false, "production", "true")).toBe("disabled");
});
