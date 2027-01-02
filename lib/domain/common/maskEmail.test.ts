import { describe, expect, it } from "vitest";
import { maskEmailAddresses } from "./maskEmail";

describe("maskEmailAddresses", () => {
  it.each([
    ["taro@example.com", "t***@example.com"],
    ["a@example.com", "a***@example.com"],
    ["taro.yamada+kakeibo@mail.example.co.jp", "t***@mail.example.co.jp"],
    ["太郎@example.com", "太***@example.com"],
    ["誤ってtaro@example.com", "誤ってt***@example.com"],
    ["誤ってtaro@example.comへ送信", "誤ってt***@example.comへ送信"],
    [
      "taro@example.com と <hanako@example.com> を取り違え",
      "t***@example.com と <h***@example.com> を取り違え",
    ],
  ])("%s の @ より前を先頭の1文字だけ残して伏せ、もう一度伏せても変わらない", (text, masked) => {
    expect(maskEmailAddresses(text)).toBe(masked);
    expect(maskEmailAddresses(masked)).toBe(masked);
  });

  it.each(["佐藤 太郎", "退会の依頼 @サポート", "", "a@", "@example.com"])(
    "メールアドレスを含まない %j は変えない",
    (text) => {
      expect(maskEmailAddresses(text)).toBe(text);
    },
  );
});
