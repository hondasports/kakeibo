import { describe, expect, it } from "vitest";
import { maskEmailsInText, maskNameOrEmail } from "./maskEmail";

describe("maskNameOrEmail（表示名）", () => {
  it.each([
    ["taro@example.com", "t***@example.com"],
    ["a@example.com", "a***@example.com"],
    ["太郎@example.com", "太***@example.com"],
    ["太郎taro@example.com", "太***@example.com"],
    ["müller@example.com", "m***@example.com"],
    ["josé.garcia@example.com", "j***@example.com"],
    ["taro(work)x@example.com", "t***@example.com"],
    ["taro@例え.jp", "t***@例え.jp"],
    ["佐藤 (taro@example.com)", "佐藤 (t***@example.com)"],
    ["太郎（仮）@example.com", "太***@example.com"],
    ["佐藤(taro@example.com)", "佐藤(t***@example.com)"],
    ["佐藤<taro@example.com>", "佐藤<t***@example.com>"],
    ["佐藤[taro@example.com]", "佐藤[t***@example.com]"],
    ["佐藤「taro@example.com」", "佐藤「t***@example.com」"],
    ["佐藤太郎（taro@example.com）", "佐藤太郎（t***@example.com）"],
  ])("%s を先頭の1文字だけ残して伏せ、もう一度伏せても変わらない", (name, masked) => {
    expect(maskNameOrEmail(name)).toBe(masked);
    expect(maskNameOrEmail(masked)).toBe(masked);
  });

  it.each(["佐藤 太郎", "佐藤@家", "家計簿@Ver.2", "我が家@2026.4", "", "a@", "@example.com"])(
    "メールアドレスでない %j は変えない",
    (name) => {
      expect(maskNameOrEmail(name)).toBe(name);
    },
  );
});

describe("maskEmailsInText（理由）", () => {
  it.each([
    ["taro.yamada+kakeibo@mail.example.co.jp", "t***@mail.example.co.jp"],
    ["誤ってtaro@example.com", "誤ってt***@example.com"],
    ["誤ってtaro@example.comへ送信", "誤ってt***@example.comへ送信"],
    ["本人 taro@my_host.example.com", "本人 t***@my_host.example.com"],
    ["連絡先 taro@例え.jp", "連絡先 t***@例え.jp"],
    ["taro＠example.comへ誤送信", "t***＠example.comへ誤送信"],
    ["依頼No.123/taro@example.com", "依頼No.123/t***@example.com"],
    ["taro@example.com/hanako@example.com", "t***@example.com/h***@example.com"],
    ["taro@例.hanako@example.com", "t***@例.***@example.com"],
    ["taro@example.com と <hanako@example.com>", "t***@example.com と <h***@example.com>"],
  ])("%s の中のアドレスだけを伏せ、もう一度伏せても変わらない", (text, masked) => {
    expect(maskEmailsInText(text)).toBe(masked);
    expect(maskEmailsInText(masked)).toBe(masked);
  });

  it.each([
    "会社の@example.comの方を招待",
    "社員（@example.com）をまとめて招待したため取消",
    "退会の依頼 @サポート",
    "",
  ])("アドレスを含まない %j は変えない", (text) => {
    expect(maskEmailsInText(text)).toBe(text);
  });
});
