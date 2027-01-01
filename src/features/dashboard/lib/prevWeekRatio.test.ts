import { describe, expect, it } from "vitest";
import { formatPrevWeekRatioWithArrow } from "./prevWeekRatio";

describe("formatPrevWeekRatioWithArrow", () => {
  it("前週比（指数）に矢印を付けてフォーマットする", () => {
    expect(formatPrevWeekRatioWithArrow(92)).toBe("92% ↓");
    expect(formatPrevWeekRatioWithArrow(109)).toBe("109% ↑");
    expect(formatPrevWeekRatioWithArrow(1200)).toBe("1200% ↑");
    expect(formatPrevWeekRatioWithArrow(100)).toBe("100%");
    expect(formatPrevWeekRatioWithArrow(null)).toBe("前週データなし");
  });
});
