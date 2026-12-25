import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  collectDocumentCssText,
  findEmotionClassName,
  mediaMinWidthRule,
} from "../../../test/cssText";
import { designTokens } from "../../../designTokens";
import { renderWithProviders } from "../../../test/render";
import { SummaryStat, SummaryStatGrid } from "./SummaryStat";

function fontSizeRuleAtMd(element: Element, fontSize: string) {
  const className = findEmotionClassName(element, "font-size");
  expect(className).toBeTruthy();
  return mediaMinWidthRule(className!, "900px", `font-size:\\s*${fontSize}`);
}

describe("SummaryStat", () => {
  it("ラベルをアクセシブルな名前に持つ group として値を strong の等幅数字で表示する", () => {
    renderWithProviders(<SummaryStat label="収入" value="3,000円" />);

    const group = screen.getByRole("group", { name: "収入" });
    expect(group).toHaveAttribute("data-metric", "収入");
    const value = within(group).getByText("3,000円");
    expect(value.tagName).toBe("STRONG");
    expect(findEmotionClassName(value, "font-variant-numeric:\\s*tabular-nums")).toBeTruthy();
    expect(findEmotionClassName(value, "font-weight:\\s*700")).toBeTruthy();
  });

  it("主役だけ一段大きい文字（md 以上で h4、ほかは h5）にする", () => {
    renderWithProviders(
      <>
        <SummaryStat label="支出" prominent value="1,200円" />
        <SummaryStat label="収入" value="50,000円" />
      </>,
    );

    const css = collectDocumentCssText();
    expect(css).toMatch(fontSizeRuleAtMd(screen.getByText("1,200円"), "1\\.75rem"));
    expect(css).not.toMatch(fontSizeRuleAtMd(screen.getByText("50,000円"), "1\\.75rem"));
  });

  it("muted のときは補助色・通常の太さにする", () => {
    renderWithProviders(
      <>
        <SummaryStat color="error.main" label="前週比" muted value="前週データなし" />
        <SummaryStat color="error.main" label="収支" value="−3,500円" />
      </>,
    );

    const muted = screen.getByText("前週データなし");
    const normal = screen.getByText("−3,500円");
    expect(getComputedStyle(muted).fontWeight).toBe("400");
    expect(getComputedStyle(normal).fontWeight).toBe("700");
    expect(muted).toHaveStyle({ color: designTokens.color.text.secondary });
    expect(normal).toHaveStyle({ color: designTokens.color.error.main });
  });

  it("detail を値の下に補助色で表示する", () => {
    renderWithProviders(<SummaryStat detail="2件の合計" label="支出" value="1,500円" />);

    expect(screen.getByRole("group", { name: "支出" })).toHaveTextContent("2件の合計");
    const detail = screen.getByText("2件の合計");
    expect(detail).toHaveStyle({
      color: designTokens.color.text.secondary,
    });
    expect(findEmotionClassName(detail, "font-variant-numeric:\\s*tabular-nums")).toBeTruthy();
  });

  it("読み込み中はラベルを残して値をスケルトンにする", () => {
    renderWithProviders(<SummaryStat isLoading label="支出" value="1,200円" />);

    const group = screen.getByRole("group", { name: "支出" });
    expect(within(group).getByText("支出")).toBeInTheDocument();
    expect(within(group).getByTestId("summary-stat-skeleton")).toBeInTheDocument();
    expect(screen.queryByText("1,200円")).not.toBeInTheDocument();
  });
});

describe("SummaryStatGrid", () => {
  it("値の数だけ列を作り、SP では主役を1行目いっぱいに置く", () => {
    const { container } = renderWithProviders(
      <SummaryStatGrid>
        <SummaryStat label="支出" prominent value="1円" />
        <SummaryStat label="収入" value="2円" />
        <SummaryStat label="収支" value="3円" />
      </SummaryStatGrid>,
    );

    const grid = container.firstElementChild!;
    const css = collectDocumentCssText();
    const className = findEmotionClassName(grid, "display:\\s*grid")!;
    expect(className).toBeTruthy();
    expect(css).toMatch(
      mediaMinWidthRule(
        className,
        "900px",
        "grid-template-columns:\\s*repeat\\(3, minmax\\(0, 1fr\\)\\)",
      ),
    );
    expect(css).toMatch(/data-prominent=.true.\]\s*\{[^}]*grid-column:\s*1 \/ -1/);
    expect(screen.getByLabelText("支出")).toHaveAttribute("data-prominent", "true");
    expect(screen.getByLabelText("収入")).not.toHaveAttribute("data-prominent");
  });
});
