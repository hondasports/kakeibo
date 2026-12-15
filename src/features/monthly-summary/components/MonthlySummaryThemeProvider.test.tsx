import { describe, expect, it } from "vitest";
import { QuietInteractionThemeProvider } from "../../ui";
import { MonthlySummaryThemeProvider } from "./MonthlySummaryThemeProvider";

describe("MonthlySummaryThemeProvider", () => {
  it("QuietInteractionThemeProviderを再exportする", () => {
    expect(MonthlySummaryThemeProvider).toBe(QuietInteractionThemeProvider);
  });
});
