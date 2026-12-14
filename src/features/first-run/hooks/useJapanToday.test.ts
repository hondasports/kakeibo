import { describe, expect, it } from "vitest";
import { useJapanToday as sharedUseJapanToday } from "../../week";
import { useJapanToday } from "./useJapanToday";

describe("useJapanToday compatibility re-export", () => {
  it("week featureの共有hookを返す", () => {
    expect(useJapanToday).toBe(sharedUseJapanToday);
  });
});
