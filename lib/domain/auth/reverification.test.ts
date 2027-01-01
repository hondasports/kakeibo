import { describe, expect, it } from "vitest";
import { evaluateReverification } from "./reverification";

const NOW_IN_SECONDS = 1_800_000_000;

function evaluate(fva: unknown, iat: unknown = NOW_IN_SECONDS, nowInSeconds = NOW_IN_SECONDS) {
  return evaluateReverification({ requirement: "strict", fva, iat, nowInSeconds });
}

describe("evaluateReverification", () => {
  it.each([
    [[9, -1], NOW_IN_SECONDS, "第一要素9分・発行直後"],
    [[8, -1], NOW_IN_SECONDS - 1, "第一要素8分・発行から1秒"],
    [[0, 8], NOW_IN_SECONDS - 1, "第二要素8分・発行から1秒"],
    [[-1, 8], NOW_IN_SECONDS - 1, "第一要素なし・第二要素8分・発行から1秒"],
    [[0, -1], NOW_IN_SECONDS - 540, "第一要素0分・発行から9分ちょうど"],
  ])("%s は strict（%s）を満たす", (fva, iat) => {
    expect(evaluate(fva, iat)).toBe("satisfied");
  });

  it.each([
    [[10, -1], NOW_IN_SECONDS, "第一要素10分ちょうど・発行直後"],
    [[9, -1], NOW_IN_SECONDS - 1, "第一要素9分・発行から1秒"],
    [[0, -1], NOW_IN_SECONDS - 541, "第一要素0分・発行から9分1秒"],
    [[0, 9], NOW_IN_SECONDS - 1, "第二要素9分・発行から1秒"],
    [[0, 10], NOW_IN_SECONDS, "第二要素10分ちょうど・発行直後"],
    [[-1, -1], NOW_IN_SECONDS, "第一・第二要素ともなし"],
  ])("%s は strict 再認証が必要（%s）", (fva, iat) => {
    expect(evaluate(fva, iat)).toBe("reverification_required");
  });

  it("iatがverifyTokenの許容範囲内の未来なら経過時間は足さず、許容を超える未来なら形式不正にする", () => {
    expect(evaluate([0, -1], NOW_IN_SECONDS + 5)).toBe("satisfied");
    expect(evaluate([0, -1], NOW_IN_SECONDS + 6)).toBe("invalid");
  });

  it.each([
    [undefined],
    [null],
    [[]],
    [[9]],
    [["9", -1]],
    [[Number.NaN, -1]],
    [[Number.POSITIVE_INFINITY, -1]],
    [[-2, -1]],
    [[-1, -2]],
  ])("fva=%s は形式不正として拒否する", (fva) => {
    expect(evaluate(fva)).toBe("invalid");
  });

  it("現在時刻が有限数でなければ形式不正として拒否する", () => {
    expect(evaluate([0, -1], NOW_IN_SECONDS, Number.NaN)).toBe("invalid");
  });

  it.each([[undefined], [null], ["1800000000"], [Number.NaN], [Number.POSITIVE_INFINITY]])(
    "iat=%s は形式不正として拒否する",
    (iat) => {
      expect(
        evaluateReverification({
          requirement: "strict",
          fva: [0, -1],
          iat,
          nowInSeconds: NOW_IN_SECONDS,
        }),
      ).toBe("invalid");
    },
  );
});
